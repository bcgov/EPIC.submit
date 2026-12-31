"""Resource tests for the package type and item type administration endpoints."""
import uuid
from http import HTTPStatus

import pytest

from submit_api.enums.package_type import PackageApprovalType
from submit_api.models import ItemType, PackageItemType, PackageType
from submit_api.models.item_type import SubmissionMethod
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_auth_header, factory_document_submission_model, factory_item_model, factory_package_model,
    factory_package_type, factory_track_phase, factory_user_model, set_global_token_info)


PACKAGE_TYPES_URL = '/api/staff/package-types'
ITEM_TYPES_URL = '/api/staff/item-types'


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
    """Authorization headers of a staff user that can create but does not have full_access."""
    claims = dict(TestJwtClaims.staff_admin_role)
    claims['realm_access'] = {'roles': ['eao_create', 'eao_view']}
    set_global_token_info(claims)
    return factory_auth_header(jwt=jwt, claims=claims)


def _phases(session, count=2):
    """Create phases of one new EA Act and work type, ordered by sort_order."""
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


def _package_type(session, item_types=(), start=None, end=None, phases=None, **overrides):
    """Persist a package type with ordered item types."""
    fields = {'name': _unique('PT'), 'title': 'Title', 'versioning_enabled': True, 'mandatory': False, **overrides}
    package_type = factory_package_type(
        session, phases=phases if phases is not None else [phase for phase in (start, end) if phase is not None],
        **fields)
    for position, item_type in enumerate(item_types, start=1):
        session.add(PackageItemType(
            package_type_id=package_type.id, item_type_id=item_type.id, sort_order=position, is_required=True))
    session.flush()
    return package_type


def _link(item_type, is_required=True):
    """Build an item type link for the update payload."""
    return {'item_type_id': item_type.id, 'is_required': is_required}


def _upload_config(**section_overrides):
    """Build a valid upload configuration."""
    return {'sections': [{'role': 'main', 'label': 'Main', 'folder': 'main_docs',
                          **section_overrides}]}


class TestAuthorization:
    """Only users with full_access can use the configuration endpoints."""

    @pytest.mark.parametrize('method, url', [
        ('get', PACKAGE_TYPES_URL), ('get', f'{PACKAGE_TYPES_URL}/1'), ('get', f'{PACKAGE_TYPES_URL}/lookups'),
        ('put', f'{PACKAGE_TYPES_URL}/1'), ('post', PACKAGE_TYPES_URL),
        ('get', ITEM_TYPES_URL), ('post', ITEM_TYPES_URL), ('put', f'{ITEM_TYPES_URL}/1'),
    ])
    def test_requires_authentication(self, client, method, url):
        """A request without a token is unauthorized."""
        response = getattr(client, method)(url, json={})

        assert response.status_code == HTTPStatus.UNAUTHORIZED

    @pytest.mark.parametrize('method, url', [
        ('get', PACKAGE_TYPES_URL), ('get', f'{PACKAGE_TYPES_URL}/1'), ('get', f'{PACKAGE_TYPES_URL}/lookups'),
        ('put', f'{PACKAGE_TYPES_URL}/1'), ('post', PACKAGE_TYPES_URL),
        ('get', ITEM_TYPES_URL), ('post', ITEM_TYPES_URL), ('put', f'{ITEM_TYPES_URL}/1'),
    ])
    def test_rejected_without_full_access(self, client, eao_create_headers, method, url):
        """eao_create alone is no longer enough, including for the existing create endpoint.

        The staff-role guard (flask-jwt-oidc) answers a token lacking the realm role with 401.
        """
        response = getattr(client, method)(url, json={}, headers=eao_create_headers)

        assert response.status_code == HTTPStatus.UNAUTHORIZED


class TestPackageTypeCreate:
    """The existing create endpoint, now restricted to full_access, as used by the configuration form."""

    def test_admin_creates_a_package_type_from_item_type_ids(self, client, session, admin_headers):
        """Phases are resolved by name and item types by id, and the result shows up in the list and detail."""
        start, middle, end = _phases(session, count=3)
        first, second = _item_type(session), _item_type(session)
        name = _unique('DPD')

        response = client.post(
            PACKAGE_TYPES_URL,
            json={
                'package_type_name': name, 'package_type_title': 'Detailed Project Description',
                'ea_act_name': start.ea_act_name, 'work_type_name': start.work_type_name,
                'phase_names': [end.name, start.name, middle.name], 'phase_label': 'Readiness Decision',
                'mandatory': True, 'approval_type': 'B', 'versioning_enabled': False, 'success_message': None,
                'item_types': [{'id': first.id, 'is_required': True}, {'id': second.id, 'is_required': False}],
            },
            headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        created = response.get_json()
        assert created['created'] is True
        detail = client.get(f"{PACKAGE_TYPES_URL}/{created['id']}", headers=admin_headers).get_json()
        assert detail['name'] == name and detail['approval_type'] == 'B' and detail['versioning_enabled'] is False
        assert [(phase['name'], phase['is_start'], phase['is_end']) for phase in detail['phases']] == [
            (start.name, True, False), (middle.name, False, False), (end.name, False, True)]
        assert [(item['id'], item['is_required']) for item in detail['item_types']] == [
            (first.id, True), (second.id, False)]

    def test_same_name_package_type_sharing_a_phase_is_a_conflict(self, client, session, admin_headers):
        """A second same-name package type may not reuse the start or end phase of the first."""
        start, middle, end = _phases(session, count=3)
        name = _unique('IPD')
        _package_type(session, [], start, middle, name=name)

        response = client.post(
            PACKAGE_TYPES_URL,
            json={
                'package_type_name': name, 'package_type_title': 'IPD',
                'ea_act_name': middle.ea_act_name, 'work_type_name': middle.work_type_name,
                'phase_names': [middle.name, end.name], 'item_types': [{'id': _item_type(session).id}],
            },
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT
        assert PackageType.find_overlapping(name, [end.id]) == []

    def test_same_name_package_type_on_free_phases_is_created(self, client, session, admin_headers):
        """Same-name package types on separate phases are allowed."""
        first_start, first_end, second_start, second_end = _phases(session, count=4)
        name = _unique('IPD')
        _package_type(session, [], first_start, first_end, name=name)

        response = client.post(
            PACKAGE_TYPES_URL,
            json={
                'package_type_name': name, 'package_type_title': 'IPD',
                'ea_act_name': second_start.ea_act_name, 'work_type_name': second_start.work_type_name,
                'phase_names': [second_start.name, second_end.name],
                'item_types': [{'id': _item_type(session).id}],
            },
            headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert response.get_json()['created'] is True


class TestPackageTypeReads:
    """Listing, detail and lookups."""

    def test_list_includes_phase_names_flags_and_counts(self, client, session, admin_headers):
        """The list exposes phase names, flags, item type count and package count."""
        start, middle, end = _phases(session, count=3)
        item_type = _item_type(session)
        package_type = _package_type(
            session, [item_type], phases=[start, middle, end], approval_type=PackageApprovalType.B, mandatory=True,
            versioning_enabled=False, phase_label='Readiness Decision')
        factory_package_model(package_type_id=package_type.id)

        response = client.get(PACKAGE_TYPES_URL, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        row = next(item for item in response.get_json() if item['id'] == package_type.id)
        assert row['name'] == package_type.name
        assert [(phase['id'], phase['is_start'], phase['is_end']) for phase in row['phases']] == [
            (start.id, True, False), (middle.id, False, False), (end.id, False, True)]
        assert row['ea_act_name'] == start.ea_act_name and row['work_type_name'] == start.work_type_name
        assert row['approval_type'] == 'B' and row['mandatory'] is True and row['versioning_enabled'] is False
        assert row['phase_label'] == 'Readiness Decision'
        assert row['item_type_count'] == 1 and row['package_count'] == 1

    def test_list_includes_phase_less_package_types(self, client, session, admin_headers):
        """Package types without phases are listed with empty phase fields."""
        package_type = _package_type(session)

        response = client.get(PACKAGE_TYPES_URL, headers=admin_headers)

        row = next(item for item in response.get_json() if item['id'] == package_type.id)
        assert row['phases'] == [] and row['ea_act_name'] is None and row['package_count'] == 0

    def test_detail_returns_ordered_item_types_and_lock(self, client, session, admin_headers):
        """Item types come back in order with required flags, upload config and in-use markers."""
        first = _item_type(session, upload_config={'sections': [_upload_config()['sections'][0]]})
        second = _item_type(session)
        package_type = _package_type(session, [first, second])
        package = factory_package_model(package_type_id=package_type.id)
        factory_item_model(package=package, item_type_id=second.id)

        response = client.get(f'{PACKAGE_TYPES_URL}/{package_type.id}', headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        data = response.get_json()
        assert data['locked'] is True and data['package_count'] == 1
        assert [item['id'] for item in data['item_types']] == [first.id, second.id]
        assert data['item_types'][0]['upload_config']['sections'][0]['folder'] == 'main_docs'
        assert [item['in_use'] for item in data['item_types']] == [False, True]

    def test_detail_unknown_package_type_is_not_found(self, client, admin_headers):
        """An unknown id returns 404."""
        response = client.get(f'{PACKAGE_TYPES_URL}/99999999', headers=admin_headers)

        assert response.status_code == HTTPStatus.NOT_FOUND

    def test_lookups_return_phase_tree_and_item_types(self, client, session, admin_headers):
        """Lookups group phases by EA Act and work type and list item types and approval types."""
        start, end = _phases(session)
        item_type = _item_type(session)

        response = client.get(f'{PACKAGE_TYPES_URL}/lookups', headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        data = response.get_json()
        ea_act = next(act for act in data['ea_acts'] if act['name'] == start.ea_act_name)
        work_type = next(item for item in ea_act['work_types'] if item['name'] == start.work_type_name)
        assert [phase['id'] for phase in work_type['phases']] == [start.id, end.id]
        assert work_type['phases'][0]['enable_submit'] is True
        assert any(item['id'] == item_type.id for item in data['item_types'])
        assert data['approval_types'] == ['A', 'B', 'C']


class TestPackageTypeUpdate:
    """Partial updates and their guard rails."""

    def test_update_changes_only_the_sent_fields(self, client, session, admin_headers):
        """Omitted fields keep their current value."""
        package_type = _package_type(session, approval_type=PackageApprovalType.A, success_message='keep me')

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'package_type_title': 'New title', 'mandatory': True}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        data = response.get_json()
        assert data['title'] == 'New title' and data['mandatory'] is True
        assert data['approval_type'] == 'A' and data['success_message'] == 'keep me'
        assert (
            'Works already in the phase get this package the next time EPIC.submit updates from EPIC.track.'
            in data['warnings']
        )

    def test_update_allows_approval_and_versioning_changes_without_packages(self, client, session, admin_headers):
        """Locked settings can change while no package uses the package type."""
        package_type = _package_type(session, approval_type=PackageApprovalType.A)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'approval_type': 'B', 'versioning_enabled': False}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert response.get_json()['approval_type'] == 'B' and response.get_json()['versioning_enabled'] is False

    @pytest.mark.parametrize('payload', [{'approval_type': 'C'}, {'versioning_enabled': False}])
    def test_update_blocks_locked_settings_when_packages_exist(self, client, session, admin_headers, payload):
        """Approval type and versioning cannot change once packages exist."""
        package_type = _package_type(session, approval_type=PackageApprovalType.A)
        factory_package_model(package_type_id=package_type.id)

        response = client.put(f'{PACKAGE_TYPES_URL}/{package_type.id}', json=payload, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    def test_update_same_locked_value_is_allowed_when_packages_exist(self, client, session, admin_headers):
        """Re-sending the current value of a locked setting is not a change."""
        package_type = _package_type(session, approval_type=PackageApprovalType.A)
        factory_package_model(package_type_id=package_type.id)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'approval_type': 'A', 'versioning_enabled': True, 'package_type_title': 'Renamed title'},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert response.get_json()['title'] == 'Renamed title'

    def test_update_rejects_name_change(self, client, session, admin_headers):
        """The package type name is immutable."""
        package_type = _package_type(session)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'package_type_name': 'Another name'}, headers=admin_headers)

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_update_unknown_package_type_is_not_found(self, client, admin_headers):
        """Updating an unknown id returns 404."""
        response = client.put(f'{PACKAGE_TYPES_URL}/99999999', json={'mandatory': True}, headers=admin_headers)

        assert response.status_code == HTTPStatus.NOT_FOUND

    @pytest.mark.parametrize('payload', [
        {'approval_type': 'Z'}, {'ea_act_name': 'Only one phase field'}, {'item_types': []},
    ])
    def test_update_rejects_invalid_payload(self, client, session, admin_headers, payload):
        """Invalid bodies return 422."""
        package_type = _package_type(session)

        response = client.put(f'{PACKAGE_TYPES_URL}/{package_type.id}', json=payload, headers=admin_headers)

        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    def test_update_phase_range_without_packages(self, client, session, admin_headers):
        """The phase range can change while no package uses the type; names resolve the phases."""
        first, second, third = _phases(session, count=3)
        package_type = _package_type(session, start=first, end=second)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'ea_act_name': first.ea_act_name, 'work_type_name': first.work_type_name,
                  'phase_names': [second.name, third.name]},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        data = response.get_json()
        assert [(phase['id'], phase['is_start'], phase['is_end']) for phase in data['phases']] == [
            (second.id, True, False), (third.id, False, True)]

    def test_update_phase_range_blocked_when_packages_exist(self, client, session, admin_headers):
        """The phase range is fixed once packages exist."""
        first, second, third = _phases(session, count=3)
        package_type = _package_type(session, start=first, end=second)
        factory_package_model(package_type_id=package_type.id)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'ea_act_name': first.ea_act_name, 'work_type_name': first.work_type_name,
                  'phase_names': [first.name, third.name]},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    def test_update_orders_phases_by_the_workflow_not_the_request(self, client, session, admin_headers):
        """The earliest phase is the start and the latest the end, whatever order the names arrive in."""
        first, second, third = _phases(session, count=3)
        package_type = _package_type(session, start=first, end=second)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'ea_act_name': first.ea_act_name, 'work_type_name': first.work_type_name,
                  'phase_names': [third.name, first.name, second.name]},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert [(phase['id'], phase['is_start'], phase['is_end']) for phase in response.get_json()['phases']] == [
            (first.id, True, False), (second.id, False, False), (third.id, False, True)]

    def test_update_rejects_unknown_phase(self, client, session, admin_headers):
        """A phase that does not exist is a bad request."""
        first, second = _phases(session)
        package_type = _package_type(session, start=first, end=second)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'ea_act_name': first.ea_act_name, 'work_type_name': first.work_type_name,
                  'phase_names': [first.name, 'No such phase']},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.BAD_REQUEST

    def test_update_adds_a_middle_phase_without_packages(self, client, session, admin_headers):
        """A middle phase can be added while no package uses the type; the start and end stay."""
        first, second, third = _phases(session, count=3)
        package_type = _package_type(session, start=first, end=third)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'ea_act_name': first.ea_act_name, 'work_type_name': first.work_type_name,
                  'phase_names': [first.name, second.name, third.name]},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert [phase['id'] for phase in response.get_json()['phases']] == [first.id, second.id, third.id]

    def test_update_adding_a_middle_phase_blocked_when_packages_exist(self, client, session, admin_headers):
        """Adding a middle phase is a change to the phases, so it is refused once packages exist."""
        first, second, third = _phases(session, count=3)
        package_type = _package_type(session, start=first, end=third)
        factory_package_model(package_type_id=package_type.id)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'ea_act_name': first.ea_act_name, 'work_type_name': first.work_type_name,
                  'phase_names': [first.name, second.name, third.name]},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    def test_update_rejects_a_middle_phase_owned_by_another_same_name_package_type(
            self, client, session, admin_headers):
        """Sharing only a middle phase with a same-name package type is a conflict."""
        first, second, third, fourth = _phases(session, count=4)
        name = 'Shared middle ' + uuid.uuid4().hex[:6]
        package_type = _package_type(session, name=name, start=first, end=second)
        _package_type(session, name=name, phases=[third, fourth])

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'ea_act_name': first.ea_act_name, 'work_type_name': first.work_type_name,
                  'phase_names': [first.name, second.name, third.name]},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    def test_update_rejects_phase_range_owned_by_another_package_type(self, client, session, admin_headers):
        """Moving onto the range of a same-name package type is a conflict."""
        first, second, third = _phases(session, count=3)
        package_type = _package_type(session, name='Shared name ' + uuid.uuid4().hex[:6], start=first, end=second)
        _package_type(session, name=package_type.name, start=second, end=third)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'ea_act_name': first.ea_act_name, 'work_type_name': first.work_type_name,
                  'phase_names': [second.name, third.name]},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    def test_update_warns_when_phase_does_not_accept_submissions(self, client, session, admin_headers):
        """A phase without enable_submit hides the package type, so the response warns."""
        first, second = _phases(session)
        second.enable_submit = False
        session.flush()
        package_type = _package_type(session, start=first, end=second)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}', json={'package_type_title': 'Changed'}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert any(second.name in warning for warning in response.get_json()['warnings'])


class TestPackageTypeItemTypes:
    """Replacing the ordered item type list."""

    def test_update_reorders_adds_and_removes_item_types(self, client, session, admin_headers):
        """The list is replaced in the order sent, with required flags."""
        first, second, third = _item_type(session), _item_type(session), _item_type(session)
        package_type = _package_type(session, [first, second])

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'item_types': [_link(third), _link(first, is_required=False)]}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        items = response.get_json()['item_types']
        assert [(item['id'], item['is_required']) for item in items] == [(third.id, True), (first.id, False)]

    def test_update_blocks_removing_an_item_type_that_packages_contain(self, client, session, admin_headers):
        """An item type that existing packages hold cannot be removed."""
        first, second = _item_type(session), _item_type(session)
        package_type = _package_type(session, [first, second])
        package = factory_package_model(package_type_id=package_type.id)
        factory_item_model(package=package, item_type_id=second.id)
        blocked_name, package_type_id, first_link = second.name, package_type.id, _link(first)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type_id}', json={'item_types': [first_link]}, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT
        assert blocked_name in response.get_data(as_text=True)

    def test_update_allows_adding_item_types_when_packages_exist(self, client, session, admin_headers):
        """Adding an item type is allowed and warns that existing packages keep their items."""
        first, second = _item_type(session), _item_type(session)
        package_type = _package_type(session, [first])
        factory_package_model(package_type_id=package_type.id)

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}',
            json={'item_types': [_link(first), _link(second)]}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert len(response.get_json()['item_types']) == 2
        assert any('keep the items' in warning for warning in response.get_json()['warnings'])

    @pytest.mark.parametrize('items', [
        lambda a, b: [_link(a), _link(a)],
        lambda a, b: [{'item_type_id': 99999999}],
    ])
    def test_update_rejects_duplicate_or_unknown_item_types(self, client, session, admin_headers, items):
        """Duplicates and unknown ids are bad requests."""
        first, second = _item_type(session), _item_type(session)
        package_type = _package_type(session, [first])

        response = client.put(
            f'{PACKAGE_TYPES_URL}/{package_type.id}', json={'item_types': items(first, second)},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.BAD_REQUEST


class TestItemTypes:
    """Item type creation and upload configuration."""

    def test_create_item_type_with_upload_config(self, client, session, admin_headers):
        """A DOCUMENT_UPLOAD item type is created with a normalized upload configuration."""
        name = _unique('Table of Responses')

        response = client.post(
            ITEM_TYPES_URL,
            json={'name': f'  {name}  ', 'submission_method': 'DOCUMENT_UPLOAD',
                  'upload_config': {'sections': [{'role': 'main', 'label': 'Table of Responses'}]}},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CREATED
        data = response.get_json()
        assert data['name'] == name and data['submission_method'] == 'DOCUMENT_UPLOAD'
        assert data['upload_config']['sections'][0]['folder'] == 'table_of_responses'
        assert ItemType.find_by_name(name) is not None

    def test_create_item_type_without_config(self, client, admin_headers):
        """The upload configuration is optional."""
        response = client.post(
            ITEM_TYPES_URL, json={'name': _unique('Plain'), 'submission_method': 'DOCUMENT_UPLOAD'},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CREATED
        assert response.get_json()['upload_config'] is None

    def test_create_rejects_duplicate_name(self, client, session, admin_headers):
        """Item type names are unique."""
        existing = _item_type(session)

        response = client.post(
            ITEM_TYPES_URL, json={'name': existing.name, 'submission_method': 'DOCUMENT_UPLOAD'},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    @pytest.mark.parametrize('payload', [
        {'name': 'x', 'submission_method': 'NOPE'},
        {'name': '   ', 'submission_method': 'DOCUMENT_UPLOAD'},
        {'submission_method': 'DOCUMENT_UPLOAD'},
        {'name': 'x', 'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': {'sections': []}},
        {'name': 'x', 'submission_method': 'FORM_SUBMISSION', 'upload_config': _upload_config()},
    ])
    def test_create_rejects_invalid_payload(self, client, admin_headers, payload):
        """Invalid names, methods and configurations return 422."""
        response = client.post(ITEM_TYPES_URL, json=payload, headers=admin_headers)

        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    def test_list_includes_package_type_usage(self, client, session, admin_headers):
        """Each item type lists the package types that use it."""
        item_type = _item_type(session)
        package_type = _package_type(session, [item_type])

        response = client.get(ITEM_TYPES_URL, headers=admin_headers)

        row = next(item for item in response.get_json() if item['id'] == item_type.id)
        assert [usage['id'] for usage in row['package_types']] == [package_type.id]

    def test_update_sets_and_clears_upload_config(self, client, session, admin_headers):
        """The upload configuration can be added and removed while no documents exist."""
        item_type = _item_type(session)

        added = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'upload_config': _upload_config()}, headers=admin_headers)
        cleared = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'upload_config': None}, headers=admin_headers)

        assert added.status_code == HTTPStatus.OK
        assert added.get_json()['upload_config']['sections'][0]['folder'] == 'main_docs'
        assert cleared.status_code == HTTPStatus.OK and cleared.get_json()['upload_config'] is None

    def test_update_rejects_name_change(self, client, session, admin_headers):
        """The name is immutable."""
        item_type = _item_type(session)

        renamed = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'name': 'Other', 'upload_config': None}, headers=admin_headers)

        assert renamed.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    def test_unused_item_type_can_switch_to_a_form(self, client, session, admin_headers):
        """Switching to FORM_SUBMISSION is allowed while unused and clears the upload layout."""
        item_type = _item_type(session, upload_config=_upload_config())

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'submission_method': 'FORM_SUBMISSION'}, headers=admin_headers)

        body = response.get_json()
        assert response.status_code == HTTPStatus.OK
        assert body['submission_method'] == 'FORM_SUBMISSION' and body['upload_config'] is None
        assert ItemType.find_by_id(item_type.id).submission_method == SubmissionMethod.FORM_SUBMISSION

    def test_unused_item_type_can_switch_to_document_upload_with_a_layout(self, client, session, admin_headers):
        """Switching to DOCUMENT_UPLOAD stores the layout sent with it."""
        item_type = _item_type(session, method=SubmissionMethod.FORM_SUBMISSION)

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}',
            json={'submission_method': 'DOCUMENT_UPLOAD', 'upload_config': _upload_config()}, headers=admin_headers)

        body = response.get_json()
        assert response.status_code == HTTPStatus.OK
        assert body['submission_method'] == 'DOCUMENT_UPLOAD'
        assert body['upload_config']['sections'][0]['folder'] == 'main_docs'

    def test_method_change_is_refused_once_a_package_contains_the_item_type(self, client, session, admin_headers):
        """An item type that a package already contains keeps its submission method."""
        item_type = _item_type(session)
        package_type = _package_type(session, [item_type])
        factory_item_model(package=factory_package_model(package_type_id=package_type.id), item_type_id=item_type.id)
        item_type_id = item_type.id

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type_id}', json={'submission_method': 'FORM_SUBMISSION'}, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT
        assert '1 package(s) already contain' in response.get_json()['message']
        assert ItemType.find_by_id(item_type_id).submission_method == SubmissionMethod.DOCUMENT_UPLOAD

    def test_item_count_is_reported(self, client, session, admin_headers):
        """The list shows how many package items use each item type."""
        used, unused = _item_type(session), _item_type(session)
        package_type = _package_type(session, [used])
        factory_item_model(package=factory_package_model(package_type_id=package_type.id), item_type_id=used.id)

        rows = {row['id']: row for row in client.get(ITEM_TYPES_URL, headers=admin_headers).get_json()}

        assert rows[used.id]['item_count'] == 1 and rows[unused.id]['item_count'] == 0

    def test_form_item_type_rejects_a_layout_when_switching(self, client, session, admin_headers):
        """A layout cannot be sent together with a switch to FORM_SUBMISSION."""
        item_type = _item_type(session)

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}',
            json={'submission_method': 'FORM_SUBMISSION', 'upload_config': _upload_config()}, headers=admin_headers)

        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    def test_geospatial_folder_is_refused_for_another_item_type(self, client, session, admin_headers):
        """The geospatial folder triggers GIS handling, so only Geospatial Information may use it."""
        item_type = _item_type(session)
        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}',
            json={'upload_config': _upload_config(folder='geospatial')}, headers=admin_headers)
        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
        assert 'geospatial' in response.get_json()['message']

    def test_geospatial_item_type_can_keep_the_geospatial_folder(self, client, session, admin_headers):
        """Geospatial Information may save a layout that uses its own folder."""
        item_type = ItemType.find_by_name('Geospatial Information') or _item_type(
            session, name='Geospatial Information')
        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}',
            json={'upload_config': _upload_config(folder='geospatial', label='Geospatial Files')},
            headers=admin_headers)
        assert response.status_code == HTTPStatus.OK
        assert response.get_json()['upload_config']['sections'][0]['folder'] == 'geospatial'

    def test_creating_an_item_type_with_the_geospatial_folder_is_refused(self, client, session, admin_headers):
        """A new item type cannot take the geospatial folder either."""
        response = client.post(
            ITEM_TYPES_URL,
            json={'name': _unique('Maps'), 'submission_method': 'DOCUMENT_UPLOAD',
                  'upload_config': _upload_config(folder='geospatial')},
            headers=admin_headers)
        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    def test_update_rejects_config_for_form_item_type(self, client, session, admin_headers):
        """Form item types cannot carry an upload configuration."""
        item_type = _item_type(session, method=SubmissionMethod.FORM_SUBMISSION)

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'upload_config': _upload_config()}, headers=admin_headers)

        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    @pytest.mark.parametrize('name', ['Management Plan', 'IEM Terms of Engagement', 'Consultation Record(s)'])
    def test_built_in_layout_item_types_cannot_be_configured(self, client, session, admin_headers, name):
        """Management Plan and IEM keep their coded layout, so an update is refused."""
        item_type = ItemType.find_by_name(name) or _item_type(session, name=name)

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'upload_config': _upload_config()}, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT
        assert 'built-in upload layout' in response.get_json()['message']

    def test_built_in_layout_flag_is_reported(self, client, session, admin_headers):
        """Item types list a built_in_layout flag so the UI can show them read-only."""
        built_in = ItemType.find_by_name('Management Plan') or _item_type(session, name='Management Plan')
        other = _item_type(session)

        rows = {row['id']: row for row in client.get(ITEM_TYPES_URL, headers=admin_headers).get_json()}

        assert rows[built_in.id]['built_in_layout'] is True
        assert rows[other.id]['built_in_layout'] is False

    def test_max_files_rules_are_stored_with_a_section(self, client, session, admin_headers):
        """A section can limit the number of files and explain the limit."""
        item_type = _item_type(session)

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}',
            json={'upload_config': _upload_config(max_files=1, max_files_message='Only one plan per submission.')},
            headers=admin_headers)

        section = response.get_json()['upload_config']['sections'][0]
        assert response.status_code == HTTPStatus.OK
        assert section['max_files'] == 1 and section['max_files_message'] == 'Only one plan per submission.'

    def test_max_files_must_be_a_positive_whole_number(self, client, session, admin_headers):
        """A zero or fractional max_files is invalid."""
        item_type = _item_type(session)

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'upload_config': _upload_config(max_files=0)},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY

    def test_update_unknown_item_type_is_not_found(self, client, admin_headers):
        """Updating an unknown id returns 404."""
        response = client.put(f'{ITEM_TYPES_URL}/99999999', json={'upload_config': None}, headers=admin_headers)

        assert response.status_code == HTTPStatus.NOT_FOUND

    def test_update_requires_the_upload_config_field(self, client, session, admin_headers):
        """An update without upload_config is invalid."""
        item_type = _item_type(session)

        response = client.put(f'{ITEM_TYPES_URL}/{item_type.id}', json={}, headers=admin_headers)

        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


class TestItemTypeDocumentGuards:
    """A layout cannot hide or re-prioritise documents that were already uploaded."""

    @staticmethod
    def _item_with_document(session, admin_headers, folder='ipds', sort_order=0):
        """Create an item type, a package holding it, and one uploaded document."""
        item_type = _item_type(session)
        package_type = _package_type(session, [item_type])
        package = factory_package_model(package_type_id=package_type.id)
        item = factory_item_model(package=package, item_type_id=item_type.id)
        created_by = TestJwtClaims.staff_admin_role['preferred_username']
        factory_document_submission_model(item, created_by, folder=folder, sort_order=sort_order)
        return item_type

    def test_used_folders_are_reported(self, client, session, admin_headers):
        """The list shows the folders holding documents with their role."""
        item_type = self._item_with_document(session, admin_headers, folder='ipds', sort_order=0)

        response = client.get(ITEM_TYPES_URL, headers=admin_headers)

        row = next(item for item in response.get_json() if item['id'] == item_type.id)
        assert row['used_folders'] == [{'folder': 'ipds', 'count': 1, 'role': 'main'}]

    def test_update_must_keep_a_section_for_every_used_folder(self, client, session, admin_headers):
        """Dropping a folder that holds documents is refused."""
        item_type = self._item_with_document(session, admin_headers, folder='ipds')

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'upload_config': _upload_config(folder='other')},
            headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT
        assert 'ipds' in response.get_data(as_text=True)

    def test_update_cannot_change_the_role_of_a_used_folder(self, client, session, admin_headers):
        """A folder holding main documents cannot become supporting."""
        item_type = self._item_with_document(session, admin_headers, folder='ipds', sort_order=0)
        config = {'sections': [
            {'role': 'main', 'label': 'Main', 'folder': 'new_main'},
            {'role': 'supporting', 'label': 'Old', 'folder': 'ipds'},
        ]}

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'upload_config': config}, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT

    def test_update_keeping_the_used_folder_is_allowed(self, client, session, admin_headers):
        """Labels can change as long as the folder and role stay."""
        item_type = self._item_with_document(session, admin_headers, folder='ipds', sort_order=0)

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}',
            json={'upload_config': _upload_config(folder='ipds', label='Renamed label')}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert response.get_json()['upload_config']['sections'][0]['label'] == 'Renamed label'

    def test_clearing_a_config_that_documents_rely_on_is_refused(self, client, session, admin_headers):
        """The layout cannot be removed once documents were uploaded with it."""
        item_type = self._item_with_document(session, admin_headers, folder='main_docs', sort_order=0)
        item_type.upload_config = _upload_config()
        session.flush()

        response = client.put(
            f'{ITEM_TYPES_URL}/{item_type.id}', json={'upload_config': None}, headers=admin_headers)

        assert response.status_code == HTTPStatus.CONFLICT
