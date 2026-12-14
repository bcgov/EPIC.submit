"""Unit tests for PackageTypeService phase range resolution."""
from unittest.mock import Mock, patch

import pytest

from submit_api.exceptions import ResourceExistsError
from submit_api.services.package_type_service import PackageTypeService


DATA = {'ea_act_name': 'EA Act (2018)', 'work_type_name': 'Assessment', 'phase_name': 'Pre-EA'}


class TestResolvePhases:
    """Resolving start and end phases from the request payload."""

    def test_no_phase_fields_returns_none_pair(self):
        """A phase-less package type has neither a start nor an end phase."""
        assert PackageTypeService._resolve_phases({}) == (None, None)

    @patch('submit_api.services.package_type_service.TrackPhase')
    def test_end_defaults_to_start_phase(self, mock_track_phase):
        """Without end_phase_name the package type is a single-phase type."""
        start = mock_track_phase.find_by_identifiers.return_value

        result = PackageTypeService._resolve_phases(DATA)

        assert result == (start, start)
        mock_track_phase.find_by_identifiers.assert_called_once_with('EA Act (2018)', 'Assessment', 'Pre-EA')

    @patch('submit_api.services.package_type_service.TrackPhase')
    def test_end_phase_looked_up_with_same_act_and_work_type(self, mock_track_phase):
        """The end phase is resolved using the start phase's EA Act and work type."""
        start, end = object(), object()
        mock_track_phase.find_by_identifiers.side_effect = [start, end]

        result = PackageTypeService._resolve_phases({**DATA, 'end_phase_name': 'Early Engagement'})

        assert result == (start, end)
        mock_track_phase.find_by_identifiers.assert_called_with('EA Act (2018)', 'Assessment', 'Early Engagement')

    @patch('submit_api.services.package_type_service.TrackPhase')
    def test_unknown_end_phase_raises(self, mock_track_phase):
        """An end phase that cannot be found is reported as an error."""
        mock_track_phase.find_by_identifiers.side_effect = [object(), None]

        with pytest.raises(ValueError, match='Early Engagement'):
            PackageTypeService._resolve_phases({**DATA, 'end_phase_name': 'Early Engagement'})

    @patch('submit_api.services.package_type_service.TrackPhase')
    def test_unknown_start_phase_raises(self, mock_track_phase):
        """A start phase that cannot be found is reported as an error."""
        mock_track_phase.find_by_identifiers.return_value = None

        with pytest.raises(ValueError, match='Pre-EA'):
            PackageTypeService._resolve_phases(DATA)


class TestEnsureNoPhaseOverlap:
    """Same-name package types must not share a phase."""

    @patch('submit_api.services.package_type_service.PackageType')
    def test_no_overlap_is_accepted(self, mock_model):
        """A free phase pair passes the check."""
        mock_model.find_overlapping.return_value = []

        PackageTypeService.ensure_no_phase_overlap('IPD', 1, 2, exclude_id=9)

        mock_model.find_overlapping.assert_called_once_with('IPD', 1, 2, 9)

    @patch('submit_api.services.package_type_service.PackageType')
    def test_shared_phase_is_a_conflict(self, mock_model):
        """A same-name package type already using one of the phases is refused."""
        mock_model.find_overlapping.return_value = [object()]

        with pytest.raises(ResourceExistsError, match='cannot share a phase'):
            PackageTypeService.ensure_no_phase_overlap('IPD', 1, 2)


class TestCreateOrUpdateOverlap:
    """The upsert refuses overlapping phases before touching item types."""

    @patch.object(PackageTypeService, '_process_item_types')
    @patch.object(PackageTypeService, '_resolve_phases')
    @patch('submit_api.services.package_type_service.PackageType')
    def test_overlapping_phase_is_refused_before_item_types(self, mock_model, mock_resolve, mock_process):
        """A new package type sharing a phase with a same-name one creates nothing."""
        mock_resolve.return_value = (Mock(id=1), Mock(id=2))
        mock_model.find_by_name_and_phases.return_value = None
        mock_model.find_overlapping.return_value = [Mock(id=7)]

        with pytest.raises(ResourceExistsError):
            PackageTypeService.create_or_update_package_type({'package_type_name': 'IPD', 'item_types': []})

        mock_process.assert_not_called()

    @patch.object(PackageTypeService, '_process_item_types', side_effect=RuntimeError('reached item types'))
    @patch.object(PackageTypeService, '_resolve_phases')
    @patch('submit_api.services.package_type_service.PackageType')
    def test_update_of_the_exact_row_excludes_it_from_the_check(self, mock_model, mock_resolve, _mock_process):
        """Updating an existing row does not treat the row as its own overlap."""
        mock_resolve.return_value = (Mock(id=1), Mock(id=2))
        mock_model.find_by_name_and_phases.return_value = Mock(id=7)
        mock_model.find_overlapping.return_value = []

        with pytest.raises(RuntimeError, match='reached item types'):
            PackageTypeService.create_or_update_package_type({'package_type_name': 'IPD', 'item_types': []})

        mock_model.find_overlapping.assert_called_once_with('IPD', 1, 2, 7)
