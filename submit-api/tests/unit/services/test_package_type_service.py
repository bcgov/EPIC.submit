"""Unit tests for PackageTypeService phase resolution."""
from unittest.mock import Mock, patch

import pytest

from submit_api.exceptions import ResourceExistsError
from submit_api.services.package_type_service import PackageTypeService


DATA = {'ea_act_name': 'EA Act (2018)', 'work_type_name': 'Assessment', 'phase_names': ['Pre-EA']}


def _phase(phase_id, sort_order=None):
    """Build a phase double."""
    return Mock(id=phase_id, sort_order=sort_order)


class TestResolvePhases:
    """Resolving the phases named in the request payload."""

    def test_no_phase_fields_returns_no_phases(self):
        """A phase-less package type has no phases."""
        assert PackageTypeService._resolve_phases({}) == []

    @pytest.mark.parametrize('missing', ['ea_act_name', 'work_type_name', 'phase_names'])
    def test_incomplete_phase_fields_return_no_phases(self, missing):
        """The EA Act, work type and phase names are needed together."""
        assert PackageTypeService._resolve_phases({**DATA, missing: None}) == []

    @patch('submit_api.services.package_type_service.TrackPhase')
    def test_single_phase(self, mock_track_phase):
        """One phase name resolves to that phase."""
        phase = mock_track_phase.find_by_identifiers.return_value

        assert PackageTypeService._resolve_phases(DATA) == [phase]
        mock_track_phase.find_by_identifiers.assert_called_once_with('EA Act (2018)', 'Assessment', 'Pre-EA')

    @patch('submit_api.services.package_type_service.TrackPhase')
    def test_phases_are_looked_up_with_the_same_act_and_work_type_and_ordered(self, mock_track_phase):
        """Every phase uses the request's EA Act and work type, and the result follows the workflow order."""
        late, early, middle = _phase(3, sort_order=30), _phase(1, sort_order=10), _phase(2, sort_order=20)
        mock_track_phase.find_by_identifiers.side_effect = [late, early, middle]

        result = PackageTypeService._resolve_phases({**DATA, 'phase_names': ['C', 'A', 'B']})

        assert result == [early, middle, late]
        assert [call.args for call in mock_track_phase.find_by_identifiers.call_args_list] == [
            ('EA Act (2018)', 'Assessment', 'C'), ('EA Act (2018)', 'Assessment', 'A'),
            ('EA Act (2018)', 'Assessment', 'B')]

    @patch('submit_api.services.package_type_service.TrackPhase')
    def test_repeated_phase_counts_once(self, mock_track_phase):
        """The same phase named twice is one phase."""
        phase = _phase(1, sort_order=1)
        mock_track_phase.find_by_identifiers.return_value = phase

        assert PackageTypeService._resolve_phases({**DATA, 'phase_names': ['A', 'A']}) == [phase]

    @patch('submit_api.services.package_type_service.TrackPhase')
    def test_unknown_phase_raises(self, mock_track_phase):
        """A phase that cannot be found is reported as an error naming it."""
        mock_track_phase.find_by_identifiers.side_effect = [_phase(1), None]

        with pytest.raises(ValueError, match='Early Engagement'):
            PackageTypeService._resolve_phases({**DATA, 'phase_names': ['Pre-EA', 'Early Engagement']})


class TestDescribePhases:
    """The phases of a package type in API form."""

    def test_lists_the_phases_in_order_with_flags(self):
        """Each entry carries the id, display name, order, submit flag and start and end flags."""
        first_phase = Mock(display_name='Display', sort_order=1, enable_submit=True)
        first_phase.name = 'Name'
        first = Mock(phase_id=1, is_start=True, is_end=False, phase=first_phase)
        last_phase = Mock(display_name=None, sort_order=2, enable_submit=False)
        last_phase.name = 'Last'
        last = Mock(phase_id=2, is_start=False, is_end=True, phase=last_phase)
        package_type = Mock(ordered_phase_mappings=[first, last])

        assert PackageTypeService.describe_phases(package_type) == [
            {'id': 1, 'name': 'Display', 'sort_order': 1, 'enable_submit': True, 'is_start': True, 'is_end': False},
            {'id': 2, 'name': 'Last', 'sort_order': 2, 'enable_submit': False, 'is_start': False, 'is_end': True},
        ]

    def test_phase_less_package_type_has_no_phases(self):
        """A package type without mappings has an empty list."""
        assert PackageTypeService.describe_phases(Mock(ordered_phase_mappings=[])) == []


class TestEnsureNoPhaseOverlap:
    """Same-name package types must not share a phase."""

    @patch('submit_api.services.package_type_service.PackageType')
    def test_no_overlap_is_accepted(self, mock_model):
        """A free phase pair passes the check."""
        mock_model.find_overlapping.return_value = []

        PackageTypeService.ensure_no_phase_overlap('IPD', {1, 2}, exclude_id=9)

        mock_model.find_overlapping.assert_called_once_with('IPD', {1, 2}, 9)

    @patch('submit_api.services.package_type_service.PackageType')
    def test_shared_phase_is_a_conflict(self, mock_model):
        """A same-name package type already using one of the phases is refused."""
        mock_model.find_overlapping.return_value = [object()]

        with pytest.raises(ResourceExistsError, match='cannot share a phase'):
            PackageTypeService.ensure_no_phase_overlap('IPD', {1, 2})


class TestCreateOrUpdateOverlap:
    """The upsert refuses overlapping phases before touching item types."""

    @patch.object(PackageTypeService, '_process_item_types')
    @patch.object(PackageTypeService, '_resolve_phases')
    @patch('submit_api.services.package_type_service.PackageType')
    def test_overlapping_phase_is_refused_before_item_types(self, mock_model, mock_resolve, mock_process):
        """A new package type sharing a phase with a same-name one creates nothing."""
        mock_resolve.return_value = [Mock(id=1), Mock(id=2), Mock(id=3)]
        mock_model.find_by_name_and_phase_ids.return_value = None
        mock_model.find_overlapping.return_value = [Mock(id=7)]

        with pytest.raises(ResourceExistsError):
            PackageTypeService.create_or_update_package_type({'package_type_name': 'IPD', 'item_types': []})

        mock_process.assert_not_called()

    @patch.object(PackageTypeService, '_process_item_types', side_effect=RuntimeError('reached item types'))
    @patch.object(PackageTypeService, '_resolve_phases')
    @patch('submit_api.services.package_type_service.PackageType')
    def test_update_of_the_exact_row_excludes_it_from_the_check(self, mock_model, mock_resolve, _mock_process):
        """Updating an existing row does not treat the row as its own overlap."""
        mock_resolve.return_value = [Mock(id=1), Mock(id=2), Mock(id=3)]
        mock_model.find_by_name_and_phase_ids.return_value = Mock(id=7)
        mock_model.find_overlapping.return_value = []

        with pytest.raises(RuntimeError, match='reached item types'):
            PackageTypeService.create_or_update_package_type({'package_type_name': 'IPD', 'item_types': []})

        mock_model.find_overlapping.assert_called_once_with('IPD', {1, 2, 3}, 7)
