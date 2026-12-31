"""Unit tests for the package type export and import service."""
from unittest.mock import Mock, patch

import pytest

from submit_api.enums.package_type import PackageApprovalType
from submit_api.exceptions import BadRequestError, ResourceExistsError, UnprocessableEntityError
from submit_api.models.item_type import SubmissionMethod
from submit_api.services.package_type_transfer_service import PackageTypeTransferService


MODULE_PATH = 'submit_api.services.package_type_transfer_service'


def _item_type(name='Detailed Project Description', method=SubmissionMethod.DOCUMENT_UPLOAD, upload_config=None):
    """Build an item type double."""
    item_type = Mock(id=7, submission_method=method, upload_config=upload_config)
    item_type.name = name
    return item_type


def _layout(folder='dpds'):
    """Return a valid upload layout."""
    return {'kind': 'document_upload', 'sections': [{'role': 'main', 'label': 'L', 'folder': folder}]}


class TestAction:
    """Summary of what an import did."""

    @pytest.mark.parametrize('created, changed, expected', [
        (True, False, 'created'), (True, True, 'created'), (False, True, 'updated'), (False, False, 'unchanged'),
    ])
    def test_action(self, created, changed, expected):
        """Created wins; otherwise any change means updated."""
        assert PackageTypeTransferService._action(created, changed) == expected  # pylint: disable=protected-access


class TestFieldChanges:
    """Settings that differ from the file."""

    def test_reports_only_differing_fields_in_export_form(self):
        """Enum values are compared by their export value."""
        package_type = Mock(title='Old', phase_label='L', approval_type=PackageApprovalType.B,
                            versioning_enabled=False, mandatory=True, success_message=None)
        config = {'title': 'New', 'phase_label': 'L', 'approval_type': 'B', 'versioning_enabled': False,
                  'mandatory': True, 'success_message': None}

        changes = PackageTypeTransferService._field_changes(package_type, config)  # pylint: disable=protected-access

        assert changes == ["Title: 'Old' → 'New'."]


class TestResolvePhaseRange:
    """Phase names are resolved in this environment."""

    RANGE = {'ea_act_name': 'A', 'work_type_name': 'W', 'start_phase_name': 'S', 'end_phase_name': 'E'}

    def test_no_phase_range_means_no_phases(self):
        """A phase-less package type resolves to no phases."""
        assert PackageTypeTransferService._resolve_phase_range(None) == []  # pylint: disable=protected-access

    @patch(f'{MODULE_PATH}.PackageTypeService._find_phase', side_effect=ValueError('Phase not found'))
    def test_unknown_phase_is_a_bad_request(self, _find):
        """A missing phase becomes a 400 with the lookup message."""
        with pytest.raises(BadRequestError, match='Phase not found'):
            PackageTypeTransferService._resolve_phase_range(  # pylint: disable=protected-access
                {'ea_act_name': 'A', 'work_type_name': 'W', 'start_phase_name': 'S'})

    def test_end_phase_before_start_is_a_bad_request(self):
        """The range must run forward."""
        phases = [Mock(id=1, sort_order=5), Mock(id=2, sort_order=2)]
        with patch(f'{MODULE_PATH}.PackageTypeService._find_phase', side_effect=phases):
            with pytest.raises(BadRequestError, match='end phase'):
                PackageTypeTransferService._resolve_phase_range(self.RANGE)  # pylint: disable=protected-access

    def test_start_and_end_phase_are_returned_in_order(self):
        """A range resolves to its start and end phase."""
        phases = [Mock(id=1, sort_order=1), Mock(id=2, sort_order=2)]
        with patch(f'{MODULE_PATH}.PackageTypeService._find_phase', side_effect=phases):
            result = PackageTypeTransferService._resolve_phase_range(self.RANGE)  # pylint: disable=protected-access

        assert result == phases

    def test_same_start_and_end_phase_is_one_phase(self):
        """A range without an end phase is a single phase."""
        phase = Mock(id=1, sort_order=1)
        with patch(f'{MODULE_PATH}.PackageTypeService._find_phase', return_value=phase):
            result = PackageTypeTransferService._resolve_phase_range(  # pylint: disable=protected-access
                {'ea_act_name': 'A', 'work_type_name': 'W', 'start_phase_name': 'S'})

        assert result == [phase]

    @patch(f'{MODULE_PATH}.PackageTypeService._resolve_phases')
    def test_phase_names_resolve_every_listed_phase(self, mock_resolve):
        """A version 2 range resolves all of its phases, middle phases included."""
        phases = [Mock(), Mock(), Mock()]
        mock_resolve.return_value = phases
        phase_range = {'ea_act_name': 'A', 'work_type_name': 'W', 'phase_names': ['S', 'M', 'E']}

        result = PackageTypeTransferService._resolve_phase_range(phase_range)  # pylint: disable=protected-access

        assert result == phases
        mock_resolve.assert_called_once_with(phase_range)

    @patch(f'{MODULE_PATH}.PackageTypeService._resolve_phases', side_effect=ValueError('Phase not found'))
    def test_unknown_phase_name_is_a_bad_request(self, _resolve):
        """A missing phase in a version 2 range becomes a 400."""
        with pytest.raises(BadRequestError, match='Phase not found'):
            PackageTypeTransferService._resolve_phase_range(  # pylint: disable=protected-access
                {'ea_act_name': 'A', 'work_type_name': 'W', 'phase_names': ['S', 'X']})


class TestImportOverlap:
    """An import cannot add a package type that shares a phase with a same-name one."""

    @patch(f'{MODULE_PATH}.PackageTypeService.ensure_no_phase_overlap', side_effect=ResourceExistsError('shares'))
    @patch(f'{MODULE_PATH}.PackageType')
    @patch.object(PackageTypeTransferService, '_apply_item_types', return_value=([], []))
    @patch.object(PackageTypeTransferService, '_resolve_phase_range')
    def test_overlapping_import_is_refused(self, mock_range, _items, mock_model, mock_check):
        """The overlap check runs with the phases from the file and the matched row excluded."""
        mock_range.return_value = [Mock(id=1), Mock(id=2)]
        mock_model.find_by_name_and_phase_ids.return_value = Mock(id=4)

        with pytest.raises(ResourceExistsError):
            PackageTypeTransferService._apply({'name': 'IPD', 'item_types': []})  # pylint: disable=protected-access

        mock_check.assert_called_once_with('IPD', {1, 2}, exclude_id=4)


class TestApplyItemType:
    """Matching item types by name and applying their layouts."""

    @staticmethod
    def _apply(entry, item_type, used_folders=None):
        """Apply one entry with the given existing item type."""
        with patch(f'{MODULE_PATH}.ItemType') as item_type_model, patch(f'{MODULE_PATH}.db'):
            item_type_model.find_by_name.return_value = item_type
            item_type_model.return_value = _item_type(entry['name'])
            return PackageTypeTransferService._apply_item_type(  # pylint: disable=protected-access
                entry, used_folders or {})

    def test_missing_item_type_is_created(self):
        """An unknown name creates the item type with the file's layout."""
        _, action = self._apply(
            {'name': 'New', 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout()}, None)

        assert action == 'created'

    def test_same_layout_is_unchanged(self):
        """An identical layout is left alone."""
        _, action = self._apply({'name': 'X', 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout()},
                                _item_type('X', upload_config=_layout()))

        assert action == 'unchanged'

    def test_different_layout_is_applied(self):
        """A different layout replaces the current one."""
        existing = _item_type('X', upload_config=None)

        _, action = self._apply(
            {'name': 'X', 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout()}, existing)

        assert action == 'layout_updated' and existing.upload_config == _layout()

    def test_different_submission_method_is_applied_to_an_unused_item_type(self):
        """The method changes through the item type rules, which refuse it once packages use the item type."""
        existing = _item_type('X', method=SubmissionMethod.FORM_SUBMISSION)
        with patch(f'{MODULE_PATH}.ItemTypeAdminService.apply_changes') as apply_changes:
            _, action = self._apply(
                {'name': 'X', 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout()}, existing)

        assert action == 'method_changed'
        apply_changes.assert_called_once_with(
            existing, {'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout()})

    def test_switch_to_a_form_drops_the_layout(self):
        """A form item type never keeps a layout from the file."""
        existing = _item_type('X')
        with patch(f'{MODULE_PATH}.ItemTypeAdminService.apply_changes') as apply_changes:
            self._apply({'name': 'X', 'submission_method': 'FORM_SUBMISSION', 'upload_config': _layout()}, existing)

        apply_changes.assert_called_once_with(existing, {'submission_method': 'FORM_SUBMISSION', 'upload_config': None})

    def test_built_in_item_type_keeps_its_method(self):
        """The method of a built-in item type is coded in the application."""
        with pytest.raises(BadRequestError, match='coded in the application'):
            self._apply({'name': 'Management Plan', 'submission_method': 'FORM_SUBMISSION'},
                        _item_type('Management Plan'))

    def test_built_in_layout_is_kept(self):
        """A built-in layout is never overwritten."""
        existing = _item_type('Management Plan')

        _, action = self._apply(
            {'name': 'Management Plan', 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout()},
            existing)

        assert action == 'layout_kept' and existing.upload_config is None

    def test_layout_dropping_a_used_folder_is_refused(self):
        """The document guard of the item type editor applies to imports too."""
        existing = _item_type('X', upload_config=_layout('dpds'))

        with pytest.raises(ResourceExistsError):
            self._apply({'name': 'X', 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout('other')},
                        existing, used_folders={7: {'dpds': {'count': 1, 'role': 'main'}}})

    def test_geospatial_folder_is_refused_for_another_item_type(self):
        """An import cannot give another item type the geospatial folder."""
        with pytest.raises(UnprocessableEntityError, match='geospatial'):
            self._apply({'name': 'X', 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout('geospatial')},
                        _item_type('X', upload_config=_layout('dpds')))

    def test_new_item_type_cannot_use_the_geospatial_folder(self):
        """A created item type goes through the folder check as well."""
        with pytest.raises(UnprocessableEntityError, match='geospatial'):
            self._apply({'name': 'Maps', 'submission_method': 'DOCUMENT_UPLOAD',
                         'upload_config': _layout('geospatial')}, None)

    def test_geospatial_item_type_keeps_the_geospatial_folder(self):
        """The Geospatial Information item type may use its folder in an import."""
        existing = _item_type('Geospatial Information', upload_config=None)
        _, action = self._apply(
            {'name': 'Geospatial Information', 'submission_method': 'DOCUMENT_UPLOAD',
             'upload_config': _layout('geospatial')}, existing)
        assert action == 'layout_updated' and existing.upload_config == _layout('geospatial')


class TestImportTransaction:
    """Dry runs roll back, real imports commit."""

    @staticmethod
    def _run(dry_run, side_effect=None):
        """Run an import with the apply step stubbed."""
        result = {'action': 'created', 'package_type': {'id': 9, 'name': 'DPD'}}
        with patch(f'{MODULE_PATH}.db') as mock_db, patch(f'{MODULE_PATH}.current_app', new=Mock()), \
                patch.object(PackageTypeTransferService, '_apply', return_value=result, side_effect=side_effect):
            savepoint = mock_db.session.begin_nested.return_value
            try:
                outcome = PackageTypeTransferService.import_package_type({'package_type': {}}, dry_run)
            except ResourceExistsError:
                outcome = None
            return outcome, savepoint, mock_db

    def test_dry_run_rolls_back(self):
        """Nothing is saved and no id is reported."""
        outcome, savepoint, mock_db = self._run(dry_run=True)

        savepoint.rollback.assert_called_once()
        mock_db.session.commit.assert_not_called()
        assert outcome['dry_run'] is True and outcome['package_type']['id'] is None

    def test_import_commits(self):
        """A real import is saved."""
        outcome, savepoint, mock_db = self._run(dry_run=False)

        savepoint.commit.assert_called_once()
        mock_db.session.commit.assert_called_once()
        assert outcome['dry_run'] is False and outcome['package_type']['id'] == 9

    def test_failure_rolls_back(self):
        """A refused change leaves nothing behind."""
        _, savepoint, mock_db = self._run(dry_run=False, side_effect=ResourceExistsError('locked'))

        savepoint.rollback.assert_called_once()
        mock_db.session.commit.assert_not_called()
