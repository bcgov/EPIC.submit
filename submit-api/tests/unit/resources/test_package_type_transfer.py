"""Resource tests for exporting and importing package type configurations."""
import uuid
from http import HTTPStatus

import pytest

from submit_api.enums.package_type import PackageApprovalType
from submit_api.models import ItemType, PackageItemType, PackageType
from submit_api.models.item_type import SubmissionMethod
from submit_api.schemas.package_type_transfer import EXPORT_FORMAT, EXPORT_VERSION
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_auth_header, factory_document_submission_model, factory_item_model, factory_package_model,
    factory_package_type, factory_track_phase, factory_user_model, set_global_token_info)


PACKAGE_TYPES_URL = '/api/staff/package-types'
IMPORT_URL = f'{PACKAGE_TYPES_URL}/import'


def _unique(prefix):
    """Return a unique name so tests never collide on unique constraints."""
    return f'{prefix} {uuid.uuid4().hex[:8]}'


@pytest.fixture()
def admin_headers(jwt, session):  # pylint: disable=unused-argument
    """Authorization headers of a staff user with full_access."""
    claims = TestJwtClaims.staff_admin_role
    set_global_token_info(claims)
    factory_user_model(auth_guid=claims['preferred_username'])
    return factory_auth_header(jwt=jwt, claims=claims)


@pytest.fixture()
def eao_create_headers(jwt, session):  # pylint: disable=unused-argument
    """Authorization headers of a staff user without full_access."""
    claims = dict(TestJwtClaims.staff_admin_role)
    claims['realm_access'] = {'roles': ['eao_create', 'eao_view']}
    set_global_token_info(claims)
    return factory_auth_header(jwt=jwt, claims=claims)


def _phases(session, count=2):
    """Create ordered phases of one new EA Act and work type."""
    ea_act, work_type = _unique('EA Act'), _unique('Work Type')
    phases = []
    for index in range(count):
        phase = factory_track_phase(
            session, ea_act_name=ea_act, work_type_name=work_type, name=_unique(f'Phase {index}'))
        phase.sort_order = index + 1
        phases.append(phase)
    session.flush()
    return phases


def _item_type(session, name=None, method=SubmissionMethod.DOCUMENT_UPLOAD, upload_config=None):
    """Persist an item type."""
    item_type = ItemType(name=name or _unique('Item'), submission_method=method, upload_config=upload_config)
    session.add(item_type)
    session.flush()
    return item_type


def _package_type(session, item_types, start, end, phases=None, **overrides):
    """Persist a package type with ordered, required item types."""
    fields = {'name': _unique('PT'), 'title': 'Title',
              'versioning_enabled': False, 'mandatory': True, 'approval_type': PackageApprovalType.B,
              'phase_label': 'Label', 'success_message': 'Thanks', **overrides}
    package_type = factory_package_type(session, phases=phases or [start, end], **fields)
    for position, item_type in enumerate(item_types, start=1):
        session.add(PackageItemType(
            package_type_id=package_type.id, item_type_id=item_type.id, sort_order=position, is_required=True))
    session.flush()
    return package_type


def _layout(folder='dpds', label='Detailed Project Description'):
    """Return a valid upload layout."""
    return {'kind': 'document_upload',
            'sections': [{'role': 'main', 'label': label, 'folder': folder}]}


def _file(start, end, item_types, **overrides):
    """Build an export file for the given phases and item type entries."""
    package_type = {
        'name': _unique('DPD'), 'title': 'Detailed Project Description', 'phase_label': 'Readiness Decision',
        'approval_type': 'B', 'versioning_enabled': False, 'mandatory': True, 'success_message': 'Thanks',
        'phase_range': {'ea_act_name': start.ea_act_name, 'work_type_name': start.work_type_name,
                        'phase_names': [start.name, end.name]},
        'item_types': item_types, **overrides,
    }
    return {'format': EXPORT_FORMAT, 'version': EXPORT_VERSION, 'package_type': package_type}


def _keys(value):
    """Yield every key of a nested JSON value."""
    if isinstance(value, dict):
        for key, child in value.items():
            yield key
            yield from _keys(child)
    elif isinstance(value, list):
        for child in value:
            yield from _keys(child)


class TestTransferAuthorization:
    """Only full_access users can export or import."""

    @pytest.mark.parametrize('method, url', [('get', f'{PACKAGE_TYPES_URL}/1/export'), ('post', IMPORT_URL)])
    def test_requires_authentication(self, client, method, url):
        """A request without a token is unauthorized."""
        assert getattr(client, method)(url, json={}).status_code == HTTPStatus.UNAUTHORIZED

    @pytest.mark.parametrize('method, url', [('get', f'{PACKAGE_TYPES_URL}/1/export'), ('post', IMPORT_URL)])
    def test_rejected_without_full_access(self, client, eao_create_headers, method, url):
        """The staff-role guard answers a token lacking full_access with 401."""
        response = getattr(client, method)(url, json={}, headers=eao_create_headers)

        assert response.status_code == HTTPStatus.UNAUTHORIZED


class TestExport:
    """The export file identifies everything by name."""

    def test_export_uses_names_and_no_database_ids(self, client, session, admin_headers):
        """Phases and item types are named, the layout is included, and no id travels."""
        start, middle, end = _phases(session, count=3)
        item_type = _item_type(session, upload_config=_layout())
        package_type = _package_type(session, [item_type], start, end, phases=[start, middle, end])

        response = client.get(f'{PACKAGE_TYPES_URL}/{package_type.id}/export', headers=admin_headers)

        body = response.get_json()
        assert response.status_code == HTTPStatus.OK
        assert body['format'] == EXPORT_FORMAT and body['version'] == EXPORT_VERSION
        assert body['package_type']['phase_range'] == {
            'ea_act_name': start.ea_act_name, 'work_type_name': start.work_type_name,
            'phase_names': [start.name, middle.name, end.name],
        }
        assert body['package_type']['approval_type'] == 'B'
        assert body['package_type']['item_types'] == [{
            'name': item_type.name, 'submission_method': 'DOCUMENT_UPLOAD', 'is_required': True,
            'upload_config': _layout(),
        }]
        assert not [key for key in _keys(body) if key == 'id' or key.endswith('_id')]

    def test_export_leaves_out_built_in_layouts(self, client, session, admin_headers):
        """Built-in layout item types are exported without an upload layout."""
        start, end = _phases(session)
        built_in = ItemType.find_by_name('Management Plan') or _item_type(session, name='Management Plan')
        package_type = _package_type(session, [built_in], start, end)

        body = client.get(f'{PACKAGE_TYPES_URL}/{package_type.id}/export', headers=admin_headers).get_json()

        assert body['package_type']['item_types'][0]['upload_config'] is None

    def test_export_unknown_package_type_is_not_found(self, client, admin_headers):
        """An unknown id returns 404."""
        response = client.get(f'{PACKAGE_TYPES_URL}/99999999/export', headers=admin_headers)

        assert response.status_code == HTTPStatus.NOT_FOUND


class TestImport:
    """Applying an export file in this environment."""

    def test_import_creates_the_package_type_and_missing_item_types(self, client, session, admin_headers):
        """Phases and existing item types are matched by name; unknown item types are created."""
        start, end = _phases(session)
        existing = _item_type(session)
        new_name = _unique('Table of Responses')
        file = _file(start, end, [
            {'name': existing.name, 'submission_method': 'DOCUMENT_UPLOAD', 'is_required': True},
            {'name': new_name, 'submission_method': 'DOCUMENT_UPLOAD', 'is_required': False,
             'upload_config': _layout(folder='table_of_responses', label='Table of Responses')},
        ])

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        body = response.get_json()
        assert response.status_code == HTTPStatus.OK
        assert body['action'] == 'created' and body['dry_run'] is False
        assert [item['action'] for item in body['item_types']] == ['unchanged', 'created']
        created = PackageType.find_by_name_and_phase_ids(file['package_type']['name'], {start.id, end.id})
        assert created is not None and created.id == body['package_type']['id']
        assert created.approval_type == PackageApprovalType.B and created.mandatory is True
        assert ItemType.find_by_name(new_name).upload_config['sections'][0]['folder'] == 'table_of_responses'
        links = PackageItemType.query.filter_by(package_type_id=created.id).order_by(PackageItemType.sort_order)
        assert [(ItemType.find_by_id(link.item_type_id).name, link.is_required) for link in links] == [
            (existing.name, True), (new_name, False)]

    def test_import_creates_a_package_type_with_middle_phases(self, client, session, admin_headers):
        """Every phase in the file is mapped, with the earliest as the start and the latest as the end."""
        start, middle, end = _phases(session, count=3)
        file = _file(start, end, [{'name': _item_type(session).name, 'submission_method': 'DOCUMENT_UPLOAD'}])
        file['package_type']['phase_range']['phase_names'] = [end.name, start.name, middle.name]

        body = client.post(IMPORT_URL, json=file, headers=admin_headers).get_json()

        assert body['action'] == 'created'
        assert body['package_type']['phase_range']['phase_names'] == [start.name, middle.name, end.name]
        created = PackageType.find_by_id(body['package_type']['id'])
        assert [(m.phase_id, m.is_start, m.is_end) for m in created.ordered_phase_mappings] == [
            (start.id, True, False), (middle.id, False, False), (end.id, False, True)]

    def test_import_reads_a_version_1_file(self, client, session, admin_headers):
        """A file with a start and an end phase is read as a package type with those two phases."""
        start, end = _phases(session)
        file = _file(start, end, [{'name': _item_type(session).name, 'submission_method': 'DOCUMENT_UPLOAD'}])
        file['version'] = 1
        file['package_type']['phase_range'] = {
            'ea_act_name': start.ea_act_name, 'work_type_name': start.work_type_name,
            'start_phase_name': start.name, 'end_phase_name': end.name}

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        created = PackageType.find_by_id(response.get_json()['package_type']['id'])
        assert created.phase_ids == {start.id, end.id}
        assert (created.start_phase.id, created.end_phase.id) == (start.id, end.id)

    def test_import_refuses_a_version_1_file_with_the_end_before_the_start(self, client, session, admin_headers):
        """A version 1 range must run forward."""
        start, end = _phases(session)
        file = _file(start, end, [{'name': _item_type(session).name, 'submission_method': 'DOCUMENT_UPLOAD'}])
        file['version'] = 1
        file['package_type']['phase_range'] = {
            'ea_act_name': start.ea_act_name, 'work_type_name': start.work_type_name,
            'start_phase_name': end.name, 'end_phase_name': start.name}

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_import_refuses_a_middle_phase_owned_by_another_same_name_package_type(
            self, client, session, admin_headers):
        """Sharing only a middle phase with a same-name package type is a conflict."""
        first, second, third, fourth = _phases(session, count=4)
        existing = _package_type(session, [_item_type(session)], first, second, phases=[first, second, third])
        file = _file(third, fourth, [{'name': _item_type(session).name, 'submission_method': 'DOCUMENT_UPLOAD'}],
                     name=existing.name)

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    def test_dry_run_reports_changes_without_saving(self, client, session, admin_headers):
        """A dry run returns the plan and leaves the database untouched."""
        start, end = _phases(session)
        new_name = _unique('New item')
        file = _file(start, end, [{'name': new_name, 'submission_method': 'DOCUMENT_UPLOAD'}])

        response = client.post(f'{IMPORT_URL}?dry_run=true', json=file, headers=admin_headers)

        body = response.get_json()
        assert response.status_code == HTTPStatus.OK
        assert body['dry_run'] is True and body['action'] == 'created' and body['package_type']['id'] is None
        assert PackageType.find_by_name_and_phase_ids(file['package_type']['name'], {start.id, end.id}) is None
        assert ItemType.find_by_name(new_name) is None

    def test_reimporting_the_same_file_is_unchanged(self, client, session, admin_headers):
        """Exporting and importing into the same environment changes nothing."""
        start, end = _phases(session)
        package_type = _package_type(session, [_item_type(session, upload_config=_layout())], start, end)
        file = client.get(f'{PACKAGE_TYPES_URL}/{package_type.id}/export', headers=admin_headers).get_json()

        body = client.post(IMPORT_URL, json=file, headers=admin_headers).get_json()

        assert body['action'] == 'unchanged'
        assert body['changes'] == [] and body['package_type']['id'] == package_type.id

    def test_import_updates_settings_item_types_and_layouts(self, client, session, admin_headers):
        """An existing package type with the same name and phases is updated."""
        start, end = _phases(session)
        first, second = _item_type(session), _item_type(session)
        package_type = _package_type(session, [first], start, end)
        file = _file(start, end, [
            {'name': second.name, 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _layout()},
            {'name': first.name, 'submission_method': 'DOCUMENT_UPLOAD', 'is_required': False},
        ], name=package_type.name, title='Renamed')

        body = client.post(IMPORT_URL, json=file, headers=admin_headers).get_json()

        assert body['action'] == 'updated'
        assert any(change.startswith('Title:') for change in body['changes'])
        assert [item['action'] for item in body['item_types']] == ['layout_updated', 'unchanged']
        assert PackageType.find_by_id(package_type.id).title == 'Renamed'
        assert ItemType.find_by_id(second.id).upload_config == _layout()

    def test_import_refuses_locked_changes_and_saves_nothing(self, client, session, admin_headers):
        """With packages in place the approval type cannot change, and nothing else is applied either."""
        start, end = _phases(session)
        item_type = _item_type(session)
        package_type = _package_type(session, [item_type], start, end)
        factory_package_model(package_type_id=package_type.id)
        package_type_id, name = package_type.id, package_type.name
        file = _file(start, end, [{'name': item_type.name, 'submission_method': 'DOCUMENT_UPLOAD'}],
                     name=name, title='Should not apply', approval_type='C')

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT
        assert PackageType.find_by_id(package_type_id).title == 'Title'

    def test_import_refuses_a_layout_that_drops_a_used_folder(self, client, session, admin_headers):
        """An item type layout is checked against documents already uploaded in this environment."""
        start, end = _phases(session)
        item_type = _item_type(session)
        package_type = _package_type(session, [item_type], start, end)
        item = factory_item_model(package=factory_package_model(package_type_id=package_type.id),
                                  item_type_id=item_type.id)
        factory_document_submission_model(
            item, TestJwtClaims.staff_admin_role['preferred_username'], folder='ipds', sort_order=0)
        file = _file(start, end, [{'name': item_type.name, 'submission_method': 'DOCUMENT_UPLOAD',
                                   'upload_config': _layout(folder='other')}], name=package_type.name)

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    def test_import_keeps_built_in_layouts(self, client, session, admin_headers):
        """A layout in the file for a built-in layout item type is ignored with a warning."""
        start, end = _phases(session)
        built_in = ItemType.find_by_name('IEM Terms of Engagement') or _item_type(
            session, name='IEM Terms of Engagement')
        file = _file(start, end, [{'name': built_in.name, 'submission_method': built_in.submission_method.value,
                                   'upload_config': _layout()}])

        body = client.post(f'{IMPORT_URL}?dry_run=true', json=file, headers=admin_headers).get_json()

        assert body['item_types'] == [{'name': built_in.name, 'action': 'layout_kept'}]
        assert any('built-in upload layout' in warning for warning in body['warnings'])

    def test_import_rejects_unknown_phases(self, client, session, admin_headers):
        """Phases must exist in this environment."""
        start, end = _phases(session)
        file = _file(start, end, [{'name': _unique('Item'), 'submission_method': 'DOCUMENT_UPLOAD'}])
        file['package_type']['phase_range']['phase_names'] = [start.name, 'No such phase']

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert 'No such phase' in response.get_json()['message']

    def test_import_changes_the_method_of_an_unused_item_type(self, client, session, admin_headers):
        """An item type that no package contains takes the submission method from the file."""
        start, end = _phases(session)
        item_type = _item_type(session, method=SubmissionMethod.FORM_SUBMISSION)
        file = _file(start, end, [{'name': item_type.name, 'submission_method': 'DOCUMENT_UPLOAD',
                                   'upload_config': _layout()}])

        body = client.post(IMPORT_URL, json=file, headers=admin_headers).get_json()

        assert body['item_types'] == [{'name': item_type.name, 'action': 'method_changed'}]
        changed = ItemType.find_by_id(item_type.id)
        assert changed.submission_method == SubmissionMethod.DOCUMENT_UPLOAD and changed.upload_config == _layout()

    def test_import_refuses_a_method_change_for_a_used_item_type(self, client, session, admin_headers):
        """A different method for an item type that packages contain stops the import."""
        start, end = _phases(session)
        item_type = _item_type(session, method=SubmissionMethod.FORM_SUBMISSION)
        package_type = _package_type(session, [item_type], start, end)
        factory_item_model(package=factory_package_model(package_type_id=package_type.id), item_type_id=item_type.id)
        file = _file(start, end, [{'name': item_type.name, 'submission_method': 'DOCUMENT_UPLOAD'}])

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT
        assert 'already contain' in response.get_json()['message']

    @pytest.mark.parametrize('mutate', [
        lambda file: file.update(format='something-else'),
        lambda file: file.update(version=3),
        lambda file: file['package_type']['phase_range'].update(start_phase_name='Both forms'),
        lambda file: file['package_type']['phase_range'].update(phase_names=[]),
        lambda file: file['package_type'].update(item_types=[]),
        lambda file: file['package_type'].update(item_types=[{'name': 'A', 'submission_method': 'X'}]),
        lambda file: file['package_type'].pop('title'),
    ])
    def test_import_rejects_files_that_are_not_valid_exports(self, client, session, admin_headers, mutate):
        """Malformed files are unprocessable."""
        start, end = _phases(session)
        file = _file(start, end, [{'name': _unique('Item'), 'submission_method': 'DOCUMENT_UPLOAD'}])
        mutate(file)

        response = client.post(IMPORT_URL, json=file, headers=admin_headers)

        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
