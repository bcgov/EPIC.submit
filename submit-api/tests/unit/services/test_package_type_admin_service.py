"""Unit tests for the package type administration guard logic."""
from unittest.mock import Mock, patch

import pytest

from submit_api.enums.package_type import PackageApprovalType
from submit_api.exceptions import BadRequestError, ResourceExistsError
from submit_api.services.package_type_admin_service import PackageTypeAdminService


MODULE_PATH = 'submit_api.services.package_type_admin_service'


def _phase(phase_id, sort_order=None, enable_submit=True, name='Phase'):
    """Build a phase double."""
    return Mock(id=phase_id, sort_order=sort_order, enable_submit=enable_submit, name=name,
                display_name=None, ea_act_name='Act', work_type_name='Work')


def _package_type(**overrides):
    """Build a package type double."""
    values = {'id': 5, 'name': 'DPD', 'approval_type': PackageApprovalType.B, 'versioning_enabled': False,
              'phase_ids': {1, 2}, 'phases': []}
    values.update(overrides)
    return Mock(**values)


class TestGuard:
    """Locked settings raise a conflict."""

    def test_guard_raises_only_when_condition_is_true(self):
        """A true condition raises a 409 that names the setting."""
        with pytest.raises(ResourceExistsError, match='approval type'):
            PackageTypeAdminService._guard(True, 'approval type')  # pylint: disable=protected-access
        PackageTypeAdminService._guard(False, 'approval type')  # pylint: disable=protected-access


class TestApplyScalarFields:
    """Simple field changes and the settings fixed by existing packages."""

    def test_unlocked_package_type_accepts_every_change(self):
        """Without packages everything can change."""
        package_type = _package_type()

        PackageTypeAdminService._apply_scalar_fields(  # pylint: disable=protected-access
            package_type,
            {'approval_type': 'C', 'versioning_enabled': True, 'package_type_title': 'T', 'mandatory': True,
             'phase_label': None, 'success_message': 'Done'},
            locked=False)

        assert package_type.approval_type == PackageApprovalType.C
        assert package_type.versioning_enabled is True
        assert package_type.title == 'T' and package_type.mandatory is True
        assert package_type.phase_label is None and package_type.success_message == 'Done'

    def test_null_approval_type_clears_it(self):
        """A null approval type removes the workflow."""
        package_type = _package_type()

        PackageTypeAdminService._apply_scalar_fields(  # pylint: disable=protected-access
            package_type, {'approval_type': None}, locked=False)

        assert package_type.approval_type is None

    @pytest.mark.parametrize('data', [{'approval_type': 'A'}, {'versioning_enabled': True}])
    def test_locked_package_type_rejects_changed_settings(self, data):
        """Approval type and versioning are fixed once packages exist."""
        with pytest.raises(ResourceExistsError):
            PackageTypeAdminService._apply_scalar_fields(  # pylint: disable=protected-access
                _package_type(), data, locked=True)

    def test_locked_package_type_accepts_unchanged_values_and_other_fields(self):
        """Unchanged locked settings and cosmetic fields remain editable."""
        package_type = _package_type()

        PackageTypeAdminService._apply_scalar_fields(  # pylint: disable=protected-access
            package_type, {'approval_type': 'B', 'versioning_enabled': False, 'package_type_title': 'New'},
            locked=True)

        assert package_type.title == 'New'

    def test_omitted_fields_are_untouched(self):
        """Fields missing from the payload keep their value."""
        package_type = _package_type(title='Keep')

        PackageTypeAdminService._apply_scalar_fields(package_type, {}, locked=True)  # pylint: disable=protected-access

        assert package_type.title == 'Keep' and package_type.approval_type == PackageApprovalType.B


class TestApplyPhases:
    """Changes to the phases a package type is mapped to."""

    DATA = {'ea_act_name': 'Act', 'work_type_name': 'Work', 'phase_names': ['A', 'B', 'C']}

    def test_no_phase_fields_leave_the_phases_alone(self):
        """A payload without the phase fields does nothing."""
        package_type = _package_type()

        PackageTypeAdminService._apply_phases(package_type, {}, locked=True)  # pylint: disable=protected-access

        package_type.set_phases.assert_not_called()

    @patch(f'{MODULE_PATH}.PackageTypeService')
    def test_unknown_phase_is_a_bad_request(self, mock_service):
        """A phase that cannot be resolved is reported to the caller."""
        mock_service._resolve_phases.side_effect = ValueError('Phase not found')  # pylint: disable=protected-access

        with pytest.raises(BadRequestError, match='Phase not found'):
            PackageTypeAdminService._apply_phases(  # pylint: disable=protected-access
                _package_type(), self.DATA, locked=False)

    @patch(f'{MODULE_PATH}.PackageTypeService')
    def test_same_phases_are_not_a_change_even_when_locked(self, mock_service):
        """Re-sending the current phases is accepted for a locked package type."""
        mock_service._resolve_phases.return_value = [_phase(1), _phase(2)]  # pylint: disable=protected-access
        package_type = _package_type(phase_ids={1, 2})

        PackageTypeAdminService._apply_phases(package_type, self.DATA, locked=True)  # pylint: disable=protected-access

        package_type.set_phases.assert_not_called()

    @patch(f'{MODULE_PATH}.PackageTypeService')
    def test_changed_phases_are_refused_when_locked(self, mock_service):
        """The phases are fixed once packages exist."""
        mock_service._resolve_phases.return_value = [_phase(3), _phase(4)]  # pylint: disable=protected-access

        with pytest.raises(ResourceExistsError, match='phases'):
            PackageTypeAdminService._apply_phases(  # pylint: disable=protected-access
                _package_type(), self.DATA, locked=True)

    @patch(f'{MODULE_PATH}.PackageTypeService')
    def test_adding_a_middle_phase_is_a_change_and_is_refused_when_locked(self, mock_service):
        """Adding a phase to the same start and end is still a change to the phases."""
        mock_service._resolve_phases.return_value = [  # pylint: disable=protected-access
            _phase(1), _phase(5), _phase(2)]

        with pytest.raises(ResourceExistsError, match='phases'):
            PackageTypeAdminService._apply_phases(  # pylint: disable=protected-access
                _package_type(phase_ids={1, 2}), self.DATA, locked=True)

    @patch(f'{MODULE_PATH}.PackageType')
    @patch(f'{MODULE_PATH}.PackageTypeService')
    def test_duplicate_phases_are_a_conflict(self, mock_service, mock_model):
        """Another same-name package type already owns exactly these phases."""
        mock_service._resolve_phases.return_value = [_phase(3), _phase(4)]  # pylint: disable=protected-access
        mock_model.find_by_name_and_phase_ids.return_value = Mock(id=99)

        with pytest.raises(ResourceExistsError, match='already exists'):
            PackageTypeAdminService._apply_phases(  # pylint: disable=protected-access
                _package_type(), self.DATA, locked=False)

    @patch(f'{MODULE_PATH}.PackageType')
    @patch(f'{MODULE_PATH}.PackageTypeService')
    def test_overlapping_phase_is_a_conflict(self, mock_service, mock_model):
        """A same-name package type sharing a phase blocks the change, and the row itself is excluded."""
        mock_service._resolve_phases.return_value = [  # pylint: disable=protected-access
            _phase(3), _phase(4), _phase(6)]
        mock_model.find_by_name_and_phase_ids.return_value = None
        mock_service.ensure_no_phase_overlap.side_effect = ResourceExistsError('shares a phase')

        with pytest.raises(ResourceExistsError, match='shares a phase'):
            PackageTypeAdminService._apply_phases(  # pylint: disable=protected-access
                _package_type(), self.DATA, locked=False)

        call = mock_service.ensure_no_phase_overlap.call_args
        assert call.args[1:] == ({3, 4, 6},) and call.kwargs == {'exclude_id': 5}

    @patch(f'{MODULE_PATH}.PackageType')
    @patch(f'{MODULE_PATH}.PackageTypeService')
    def test_valid_change_assigns_all_the_phases(self, mock_service, mock_model):
        """Free phases, including middle ones, are applied to the package type."""
        phases = [_phase(3, sort_order=1), _phase(4, sort_order=2), _phase(6, sort_order=3)]
        mock_service._resolve_phases.return_value = phases  # pylint: disable=protected-access
        mock_model.find_by_name_and_phase_ids.return_value = None
        package_type = _package_type()

        PackageTypeAdminService._apply_phases(package_type, self.DATA, locked=False)  # pylint: disable=protected-access

        package_type.set_phases.assert_called_once_with(phases)


class TestPhaseWarnings:
    """Phases that do not accept submissions."""

    def test_warns_for_each_phase_without_enable_submit(self):
        """A hidden phase is called out by name, including middle phases."""
        disabled_end = _phase(3, enable_submit=False)
        disabled_end.display_name = 'Readiness Decision'
        disabled_middle = _phase(2, enable_submit=False)
        disabled_middle.display_name = 'Middle Phase'
        package_type = _package_type(phases=[_phase(1), disabled_middle, disabled_end])

        warnings = PackageTypeAdminService._phase_warnings(package_type)  # pylint: disable=protected-access

        assert len(warnings) == 2
        assert 'Middle Phase' in warnings[0] and 'Readiness Decision' in warnings[1]

    def test_no_warning_when_phases_accept_submissions_or_are_absent(self):
        """Enabled phases and phase-less types produce no warning."""
        assert PackageTypeAdminService._phase_warnings(  # pylint: disable=protected-access
            _package_type(phases=[_phase(1), _phase(2)])) == []
        assert PackageTypeAdminService._phase_warnings(_package_type()) == []  # pylint: disable=protected-access


class TestUpdatePackageType:
    """Whole-update orchestration."""

    @patch(f'{MODULE_PATH}.current_app', new=Mock())
    @patch(f'{MODULE_PATH}.db')
    def test_failure_rolls_back_and_reraises(self, mock_db):
        """A guard failure leaves no partial change behind."""
        package_type = _package_type()
        with patch.object(PackageTypeAdminService, '_get_or_404', return_value=package_type), \
                patch.object(PackageTypeAdminService, '_package_count', return_value=3):
            with pytest.raises(ResourceExistsError):
                PackageTypeAdminService.update_package_type(5, {'approval_type': 'C'})

        mock_db.session.rollback.assert_called_once()
        mock_db.session.commit.assert_not_called()

    @patch(f'{MODULE_PATH}.current_app', new=Mock())
    @patch(f'{MODULE_PATH}.db')
    def test_name_change_is_rejected_before_touching_anything(self, mock_db):
        """The package type name cannot change."""
        with patch.object(PackageTypeAdminService, '_get_or_404', return_value=_package_type()):
            with pytest.raises(BadRequestError):
                PackageTypeAdminService.update_package_type(5, {'package_type_name': 'Other'})

        mock_db.session.commit.assert_not_called()


class TestGuardFixedItemTypes:
    """Management Plan and IEM package types keep their item types."""

    @staticmethod
    def _links(*pairs):
        """Build current links keyed by item type id."""
        return {item_type_id: Mock(is_required=is_required) for item_type_id, is_required in pairs}

    @staticmethod
    def _named(name):
        """Build a package type double with a real name (Mock reserves the name argument)."""
        package_type = _package_type()
        package_type.name = name
        return package_type

    @pytest.mark.parametrize('name', ['Management Plan', 'IEM'])
    @pytest.mark.parametrize('requested', [
        [{'item_type_id': 1, 'is_required': True}],
        [{'item_type_id': 1, 'is_required': True}, {'item_type_id': 2, 'is_required': False}],
        [{'item_type_id': 1, 'is_required': True}, {'item_type_id': 2, 'is_required': True},
         {'item_type_id': 3, 'is_required': True}],
    ])
    def test_removing_adding_or_changing_required_is_refused(self, name, requested):
        """Any change other than order raises a 409."""
        with pytest.raises(ResourceExistsError, match='fixed'):
            PackageTypeAdminService._guard_fixed_item_types(  # pylint: disable=protected-access
                self._named(name), self._links((1, True), (2, True)), requested)

    def test_reordering_is_allowed(self):
        """The same item types in another order pass."""
        PackageTypeAdminService._guard_fixed_item_types(  # pylint: disable=protected-access
            self._named('IEM'), self._links((1, True), (2, True)),
            [{'item_type_id': 2, 'is_required': True}, {'item_type_id': 1, 'is_required': True}])

    def test_other_package_types_and_new_ones_are_not_guarded(self):
        """Other names, and a package type without links yet, can set any item types."""
        PackageTypeAdminService._guard_fixed_item_types(  # pylint: disable=protected-access
            self._named('DPD'), self._links((1, True)), [])
        PackageTypeAdminService._guard_fixed_item_types(  # pylint: disable=protected-access
            self._named('IEM'), {}, [{'item_type_id': 5, 'is_required': True}])
