"""Unit tests for the phase administration service."""
from unittest.mock import Mock, patch

import pytest

from submit_api.exceptions import ResourceNotFoundError
from submit_api.services.track_phase_admin_service import TrackPhaseAdminService


MODULE_PATH = 'submit_api.services.track_phase_admin_service'


class TestFoldImpact:
    """Combining work counts and package type ranges."""

    def test_counts_works_and_distinct_package_types_per_phase(self):
        """A package type counts once per phase it is mapped to, including middle phases."""
        impact = TrackPhaseAdminService.fold_impact(
            {1: 3},
            [(10, 1), (10, 2), (10, 3), (11, 1), (13, 2), (13, 2)])

        assert impact == {
            1: {'work_count': 3, 'package_type_count': 2},
            2: {'work_count': 0, 'package_type_count': 2},
            3: {'work_count': 0, 'package_type_count': 1},
        }

    def test_phases_with_nothing_attached_are_absent(self):
        """Phases without works or package types have no entry."""
        assert TrackPhaseAdminService.fold_impact({}, []) == {}

    def test_phase_with_works_but_no_package_types(self):
        """Works alone still produce an entry."""
        assert TrackPhaseAdminService.fold_impact({5: 2}, []) == {5: {'work_count': 2, 'package_type_count': 0}}


class TestSerialize:
    """Admin view of a phase."""

    def test_uses_display_name_as_label_and_defaults_the_counts(self):
        """The label prefers the Submit display name and counts default to zero."""
        phase = Mock(id=4, display_name='Readiness Decision', ea_act_name='Act', work_type_name='Work',
                     sort_order=2, enable_submit=True)
        phase.name = 'Readiness'

        result = TrackPhaseAdminService.serialize(phase, None)

        assert result['label'] == 'Readiness Decision' and result['name'] == 'Readiness'
        assert result['work_count'] == 0 and result['package_type_count'] == 0

    def test_falls_back_to_the_name_without_a_display_name(self):
        """The label falls back to the phase name."""
        phase = Mock(id=4, display_name=None, ea_act_name='Act', work_type_name='Work', sort_order=1,
                     enable_submit=False)
        phase.name = 'Early Engagement'

        assert TrackPhaseAdminService.serialize(phase, {'work_count': 1, 'package_type_count': 2})['label'] == \
            'Early Engagement'


class TestSetEnableSubmit:
    """Changing the flag."""

    @patch(f'{MODULE_PATH}.current_app', new=Mock())
    @patch(f'{MODULE_PATH}.db')
    @patch(f'{MODULE_PATH}.TrackPhase')
    def test_changes_and_commits_when_the_value_differs(self, mock_model, mock_db):
        """A real change is committed."""
        phase = Mock(id=1, is_deleted=False, enable_submit=False, display_name=None, ea_act_name='A',
                     work_type_name='W', sort_order=1)
        phase.name = 'P'
        mock_model.find_by_id.return_value = phase
        with patch.object(TrackPhaseAdminService, 'impact_by_phase', return_value={}):
            result = TrackPhaseAdminService.set_enable_submit(1, True)

        assert phase.enable_submit is True and result['enable_submit'] is True
        mock_db.session.commit.assert_called_once()

    @patch(f'{MODULE_PATH}.current_app', new=Mock())
    @patch(f'{MODULE_PATH}.db')
    @patch(f'{MODULE_PATH}.TrackPhase')
    def test_does_not_commit_when_nothing_changes(self, mock_model, mock_db):
        """The same value is a no-op."""
        phase = Mock(id=1, is_deleted=False, enable_submit=True, display_name=None, ea_act_name='A',
                     work_type_name='W', sort_order=1)
        phase.name = 'P'
        mock_model.find_by_id.return_value = phase
        with patch.object(TrackPhaseAdminService, 'impact_by_phase', return_value={}):
            TrackPhaseAdminService.set_enable_submit(1, True)

        mock_db.session.commit.assert_not_called()

    @patch(f'{MODULE_PATH}.TrackPhase')
    @pytest.mark.parametrize('found', [None, Mock(is_deleted=True)])
    def test_missing_or_deleted_phase_is_not_found(self, mock_model, found):
        """Unknown and deleted phases cannot be changed."""
        mock_model.find_by_id.return_value = found

        with pytest.raises(ResourceNotFoundError):
            TrackPhaseAdminService.set_enable_submit(1, True)
