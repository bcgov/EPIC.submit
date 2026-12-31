"""Unit tests for the item type administration guard logic."""
from unittest.mock import Mock, patch

import pytest

from submit_api.exceptions import ResourceExistsError, UnprocessableEntityError
from submit_api.models.item_type import SubmissionMethod
from submit_api.services.item_type_admin_service import ItemTypeAdminService


MODULE_PATH = 'submit_api.services.item_type_admin_service'


def _config(*sections):
    """Build a normalized config from (folder, role) pairs."""
    return {'sections': [{'role': role, 'label': folder, 'folder': folder}
                         for folder, role in sections]}


class TestFoldUsedFolders:
    """Folding document rows into per item type folder usage."""

    def test_counts_documents_per_folder(self):
        """Rows of the same folder are summed."""
        rows = [(1, 'ipds', 0, 2), (1, 'ipds', 0, 1), (2, 'plans', 1, 4)]

        result = ItemTypeAdminService.fold_used_folders(rows)

        assert result == {
            1: {'ipds': {'count': 3, 'role': 'main'}},
            2: {'plans': {'count': 4, 'role': 'supporting'}},
        }

    def test_mixed_sort_orders_have_no_role(self):
        """A folder holding both priorities has no single role to protect."""
        result = ItemTypeAdminService.fold_used_folders([(1, 'docs', 0, 1), (1, 'docs', 1, 1)])

        assert result[1]['docs'] == {'count': 2, 'role': None}

    def test_no_rows_means_no_usage(self):
        """Nothing uploaded means nothing is locked."""
        assert ItemTypeAdminService.fold_used_folders([]) == {}


class TestValidateConfigAgainstDocuments:
    """Layout changes against folders that already hold documents."""

    def test_no_documents_allows_any_layout(self):
        """Without uploaded documents there is nothing to protect."""
        ItemTypeAdminService.validate_config_against_documents(_config(('a', 'main')), {}, had_config=True)
        ItemTypeAdminService.validate_config_against_documents(None, {}, had_config=True)

    def test_keeping_used_folders_with_same_role_is_allowed(self):
        """Used folders may stay, and new sections may be added."""
        used = {'ipds': {'count': 2, 'role': 'main'}}

        ItemTypeAdminService.validate_config_against_documents(
            _config(('ipds', 'main'), ('extra', 'supporting')), used, had_config=False)

    def test_dropping_a_used_folder_is_refused(self):
        """A used folder must keep a section."""
        used = {'ipds': {'count': 2, 'role': 'main'}}

        with pytest.raises(ResourceExistsError, match='ipds'):
            ItemTypeAdminService.validate_config_against_documents(_config(('other', 'main')), used, had_config=False)

    def test_changing_the_role_of_a_used_folder_is_refused(self):
        """Main documents cannot be turned into supporting ones."""
        used = {'ipds': {'count': 2, 'role': 'main'}}
        config = _config(('new_main', 'main'), ('ipds', 'supporting'))

        with pytest.raises(ResourceExistsError, match='role'):
            ItemTypeAdminService.validate_config_against_documents(config, used, had_config=False)

    def test_unknown_role_does_not_block(self):
        """A folder with mixed priorities is not role-checked."""
        used = {'docs': {'count': 2, 'role': None}}

        ItemTypeAdminService.validate_config_against_documents(_config(('docs', 'supporting'), ('m', 'main')), used,
                                                               had_config=False)

    def test_removing_a_config_with_documents_is_refused(self):
        """A layout that documents rely on cannot be removed."""
        used = {'docs': {'count': 1, 'role': 'main'}}

        with pytest.raises(ResourceExistsError, match='cannot be removed'):
            ItemTypeAdminService.validate_config_against_documents(None, used, had_config=True)

    def test_clearing_a_never_configured_item_type_is_a_no_op(self):
        """Clearing a missing config is harmless."""
        used = {'docs': {'count': 1, 'role': 'main'}}

        ItemTypeAdminService.validate_config_against_documents(None, used, had_config=False)


class TestEnsureConfigAllowed:
    """Upload configurations only apply to document upload item types."""

    def test_form_item_type_cannot_carry_a_config(self):
        """FORM_SUBMISSION item types reject an upload configuration."""
        with pytest.raises(UnprocessableEntityError):
            ItemTypeAdminService._ensure_config_allowed(  # pylint: disable=protected-access
                SubmissionMethod.FORM_SUBMISSION, _config(('a', 'main')))

    def test_document_item_type_accepts_a_config_or_none(self):
        """DOCUMENT_UPLOAD item types accept a configuration or none."""
        ItemTypeAdminService._ensure_config_allowed(  # pylint: disable=protected-access
            SubmissionMethod.DOCUMENT_UPLOAD, _config(('a', 'main')))
        ItemTypeAdminService._ensure_config_allowed(  # pylint: disable=protected-access
            SubmissionMethod.DOCUMENT_UPLOAD, None)


class TestCreateItemType:
    """Item type creation."""

    @patch(f'{MODULE_PATH}.current_app', new=Mock())
    @patch(f'{MODULE_PATH}.db')
    @patch(f'{MODULE_PATH}.ItemType')
    def test_create_strips_the_name_and_persists(self, mock_model, mock_db):
        """The name is trimmed and the item type is committed."""
        mock_model.find_by_name.return_value = None
        with patch.object(ItemTypeAdminService, 'describe', return_value=[{'id': 1}]):
            result = ItemTypeAdminService.create_item_type(
                {'name': '  Table of Responses  ', 'submission_method': 'DOCUMENT_UPLOAD'})

        assert result == {'id': 1}
        assert mock_model.call_args.kwargs['name'] == 'Table of Responses'
        mock_db.session.commit.assert_called_once()

    @patch(f'{MODULE_PATH}.ItemType')
    def test_create_rejects_an_existing_name(self, mock_model):
        """Item type names are unique."""
        mock_model.find_by_name.return_value = Mock()

        with pytest.raises(ResourceExistsError):
            ItemTypeAdminService.create_item_type({'name': 'Existing', 'submission_method': 'DOCUMENT_UPLOAD'})

    def test_create_rejects_a_blank_name(self):
        """A blank name is invalid."""
        with pytest.raises(UnprocessableEntityError):
            ItemTypeAdminService.create_item_type({'name': '   ', 'submission_method': 'DOCUMENT_UPLOAD'})


class TestBuiltInLayouts:
    """Item types with a layout coded in the application."""

    @pytest.mark.parametrize('name', ['Management Plan', 'IEM Terms of Engagement', 'Consultation Record(s)'])
    def test_update_is_refused(self, name):
        """A built-in layout item type cannot be reconfigured."""
        item_type = Mock(id=1, submission_method=SubmissionMethod.DOCUMENT_UPLOAD, upload_config=None)
        item_type.name = name

        with patch.object(ItemTypeAdminService, '_get_or_404', return_value=item_type):
            with pytest.raises(ResourceExistsError, match='built-in upload layout'):
                ItemTypeAdminService.update_item_type(1, {'upload_config': None})

    def test_other_item_types_are_not_blocked_by_the_built_in_check(self):
        """Only the built-in names are locked; other item types reach the document guards."""
        item_type = Mock(id=2, submission_method=SubmissionMethod.DOCUMENT_UPLOAD, upload_config=None)
        item_type.name = 'Detailed Project Description'

        with patch.object(ItemTypeAdminService, '_get_or_404', return_value=item_type), \
                patch.object(ItemTypeAdminService, 'used_folders_by_item_type', return_value={}), \
                patch.object(ItemTypeAdminService, 'describe', return_value=[{'id': 2}]), \
                patch('submit_api.services.item_type_admin_service.current_app', new=Mock()), \
                patch('submit_api.services.item_type_admin_service.db'):
            assert ItemTypeAdminService.update_item_type(2, {'upload_config': None}) == {'id': 2}


class TestApplyChanges:
    """Submission method and layout changes."""

    @staticmethod
    def _item(method=SubmissionMethod.DOCUMENT_UPLOAD, upload_config=None):
        """Build an item type double."""
        item_type = Mock(id=3, submission_method=method, upload_config=upload_config)
        item_type.name = 'Table of Responses'
        return item_type

    def test_unused_item_type_switches_to_a_form_and_loses_its_layout(self):
        """With no package items the method changes and the layout is cleared."""
        item_type = self._item(upload_config=_config(('dpds', 'main')))
        with patch.object(ItemTypeAdminService, 'item_counts_by_item_type', return_value={}):
            ItemTypeAdminService.apply_changes(item_type, {'submission_method': 'FORM_SUBMISSION'})

        assert item_type.submission_method == SubmissionMethod.FORM_SUBMISSION
        assert item_type.upload_config is None

    def test_used_item_type_keeps_its_method(self):
        """A package item of the type blocks the change."""
        item_type = self._item()
        with patch.object(ItemTypeAdminService, 'item_counts_by_item_type', return_value={3: 2}):
            with pytest.raises(ResourceExistsError, match='2 package'):
                ItemTypeAdminService.apply_changes(item_type, {'submission_method': 'FORM_SUBMISSION'})

        assert item_type.submission_method == SubmissionMethod.DOCUMENT_UPLOAD

    def test_same_method_is_not_a_change(self):
        """Sending the current method does not look at usage."""
        item_type = self._item(method=SubmissionMethod.FORM_SUBMISSION)
        with patch.object(ItemTypeAdminService, 'item_counts_by_item_type') as counts:
            ItemTypeAdminService.apply_changes(item_type, {'submission_method': 'FORM_SUBMISSION'})

        counts.assert_not_called()

    def test_layout_with_a_switch_to_a_form_is_rejected(self):
        """A form item type cannot carry a layout."""
        with patch.object(ItemTypeAdminService, 'item_counts_by_item_type', return_value={}):
            with pytest.raises(UnprocessableEntityError):
                ItemTypeAdminService.apply_changes(self._item(), {
                    'submission_method': 'FORM_SUBMISSION', 'upload_config': _config(('dpds', 'main')),
                })


class TestEnsureFoldersAllowed:
    """Folders that trigger platform behaviour belong to one item type."""

    def test_geospatial_folder_is_allowed_for_the_geospatial_item_type(self):
        """The Geospatial Information item type may keep its geospatial section."""
        ItemTypeAdminService.ensure_folders_allowed('Geospatial Information', _config(('geospatial', 'main')))

    @pytest.mark.parametrize('name', ['Engagement Plan', 'Table of Responses'])
    def test_geospatial_folder_is_refused_for_other_item_types(self, name):
        """Another item type cannot trigger the GIS handling."""
        with pytest.raises(UnprocessableEntityError, match='geospatial'):
            ItemTypeAdminService.ensure_folders_allowed(name, _config(('geospatial', 'main')))

    def test_ordinary_folders_are_allowed_for_any_item_type(self):
        """Only restricted folders are checked."""
        ItemTypeAdminService.ensure_folders_allowed('Engagement Plan', _config(('plans', 'main')))

    @pytest.mark.parametrize('config', [None, {}, {'sections': []}])
    def test_no_layout_has_nothing_to_check(self, config):
        """A missing or empty layout is fine."""
        ItemTypeAdminService.ensure_folders_allowed('Engagement Plan', config)

    @patch(f'{MODULE_PATH}.ItemType')
    def test_create_refuses_the_geospatial_folder_on_another_name(self, mock_model):
        """Creating an item type goes through the folder check."""
        mock_model.find_by_name.return_value = None
        with pytest.raises(UnprocessableEntityError, match='geospatial'):
            ItemTypeAdminService.create_item_type({
                'name': 'Maps', 'submission_method': 'DOCUMENT_UPLOAD',
                'upload_config': _config(('geospatial', 'main')),
            })

    def test_update_refuses_the_geospatial_folder_on_another_item_type(self):
        """Saving a layout goes through the folder check."""
        item_type = Mock(id=4, submission_method=SubmissionMethod.DOCUMENT_UPLOAD, upload_config=None)
        item_type.name = 'Engagement Plan'
        with patch.object(ItemTypeAdminService, '_get_or_404', return_value=item_type), \
                patch.object(ItemTypeAdminService, 'used_folders_by_item_type', return_value={}):
            with pytest.raises(UnprocessableEntityError, match='geospatial'):
                ItemTypeAdminService.update_item_type(4, {'upload_config': _config(('geospatial', 'main'))})

    def test_update_saves_the_geospatial_folder_on_the_geospatial_item_type(self):
        """The Geospatial Information layout can keep its geospatial folder."""
        item_type = Mock(id=5, submission_method=SubmissionMethod.DOCUMENT_UPLOAD, upload_config=None)
        item_type.name = 'Geospatial Information'
        config = _config(('geospatial', 'main'))
        with patch.object(ItemTypeAdminService, '_get_or_404', return_value=item_type), \
                patch.object(ItemTypeAdminService, 'used_folders_by_item_type', return_value={}), \
                patch.object(ItemTypeAdminService, 'describe', return_value=[{'id': 5}]), \
                patch(f'{MODULE_PATH}.current_app', new=Mock()), patch(f'{MODULE_PATH}.db'):
            assert ItemTypeAdminService.update_item_type(5, {'upload_config': config}) == {'id': 5}
        assert item_type.upload_config == config
