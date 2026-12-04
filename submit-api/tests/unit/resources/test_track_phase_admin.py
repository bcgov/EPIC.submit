"""Resource tests for the phase administration endpoints."""
import uuid
from http import HTTPStatus

import pytest

from submit_api.models import PackageType, TrackPhase
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_auth_header, factory_project_model, factory_track_phase, factory_track_work, factory_user_model,
    set_global_token_info)


PHASES_URL = '/api/staff/track-phases'
LOOKUPS_URL = '/api/staff/package-types/lookups'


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


def _phase(session, enable_submit=False):
    """Create a phase of a fresh EA Act and work type."""
    suffix = uuid.uuid4().hex[:8]
    phase = factory_track_phase(
        session, ea_act_name=f'Act {suffix}', work_type_name=f'Work {suffix}', name=f'Phase {suffix}',
        enable_submit=enable_submit)
    phase.sort_order = 1
    session.flush()
    return phase


class TestAuthorization:
    """Only full_access can use the phase endpoints."""

    @pytest.mark.parametrize('method, url', [('get', PHASES_URL), ('put', f'{PHASES_URL}/1')])
    def test_requires_authentication(self, client, method, url):
        """A request without a token is unauthorized."""
        assert getattr(client, method)(url, json={'enable_submit': True}).status_code == HTTPStatus.UNAUTHORIZED

    @pytest.mark.parametrize('method, url', [('get', PHASES_URL), ('put', f'{PHASES_URL}/1')])
    def test_rejected_without_full_access(self, client, eao_create_headers, method, url):
        """eao_create alone is not enough; the staff-role guard answers 401."""
        response = getattr(client, method)(url, json={'enable_submit': True}, headers=eao_create_headers)

        assert response.status_code == HTTPStatus.UNAUTHORIZED


class TestListPhases:
    """Listing phases with what depends on them."""

    def test_lists_phases_with_work_and_package_type_counts(self, client, session, admin_headers):
        """Each phase reports the works in it and the package types whose range includes it."""
        start, end = _phase(session), _phase(session)
        project = factory_project_model()
        factory_track_work(session, project_id=project.id, phase_id=start.id)
        factory_track_work(session, project_id=project.id, phase_id=start.id)
        session.add(PackageType(name=f'PT {start.id}', start_phase_id=start.id, end_phase_id=end.id))
        session.add(PackageType(name=f'Single {start.id}', start_phase_id=start.id, end_phase_id=start.id))
        session.flush()

        response = client.get(PHASES_URL, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        rows = {row['id']: row for row in response.get_json()}
        assert rows[start.id]['work_count'] == 2 and rows[start.id]['package_type_count'] == 2
        assert rows[end.id]['work_count'] == 0 and rows[end.id]['package_type_count'] == 1
        assert rows[start.id]['enable_submit'] is False
        assert rows[start.id]['ea_act_name'] == start.ea_act_name and rows[start.id]['label'] == start.name

    def test_excludes_deleted_and_inactive_phases(self, client, session, admin_headers):
        """Soft-deleted and inactive phases are not listed."""
        deleted = factory_track_phase(session, is_deleted=True)
        inactive = factory_track_phase(session, is_active=False)

        ids = [row['id'] for row in client.get(PHASES_URL, headers=admin_headers).get_json()]

        assert deleted.id not in ids and inactive.id not in ids

    def test_lookups_include_the_same_impact_counts(self, client, session, admin_headers):
        """The package type form sees the counts too, so it can explain what enabling a phase does."""
        phase = _phase(session)
        session.add(PackageType(name=f'PT {phase.id}', start_phase_id=phase.id, end_phase_id=phase.id))
        session.flush()

        data = client.get(LOOKUPS_URL, headers=admin_headers).get_json()

        act = next(item for item in data['ea_acts'] if item['name'] == phase.ea_act_name)
        row = act['work_types'][0]['phases'][0]
        assert row['id'] == phase.id and row['package_type_count'] == 1 and row['work_count'] == 0


class TestUpdatePhase:
    """Turning submissions on and off."""

    def test_enables_a_phase(self, client, session, admin_headers):
        """Submissions can be enabled, and the change is stored."""
        phase = _phase(session, enable_submit=False)

        response = client.put(f'{PHASES_URL}/{phase.id}', json={'enable_submit': True}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert response.get_json()['enable_submit'] is True
        assert TrackPhase.find_by_id(phase.id).enable_submit is True

    def test_disables_a_phase(self, client, session, admin_headers):
        """Submissions can be turned off again."""
        phase = _phase(session, enable_submit=True)

        response = client.put(f'{PHASES_URL}/{phase.id}', json={'enable_submit': False}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK
        assert response.get_json()['enable_submit'] is False

    def test_setting_the_current_value_is_a_no_op(self, client, session, admin_headers):
        """Repeating a request is safe."""
        phase = _phase(session, enable_submit=True)

        response = client.put(f'{PHASES_URL}/{phase.id}', json={'enable_submit': True}, headers=admin_headers)

        assert response.status_code == HTTPStatus.OK and response.get_json()['enable_submit'] is True

    def test_makes_package_types_of_the_phase_available(self, client, session, admin_headers):
        """Enabling a phase is what makes its package types appear for the phase."""
        phase = _phase(session, enable_submit=False)
        package_type = PackageType(name=f'PT {phase.id}', start_phase_id=phase.id, end_phase_id=phase.id)
        session.add(package_type)
        session.flush()
        assert PackageType.find_by_phase_id(phase.id) == []

        client.put(f'{PHASES_URL}/{phase.id}', json={'enable_submit': True}, headers=admin_headers)

        assert [item.id for item in PackageType.find_by_phase_id(phase.id)] == [package_type.id]

    def test_unknown_phase_is_not_found(self, client, admin_headers):
        """Updating an unknown phase returns 404."""
        response = client.put(f'{PHASES_URL}/99999999', json={'enable_submit': True}, headers=admin_headers)

        assert response.status_code == HTTPStatus.NOT_FOUND

    def test_deleted_phase_is_not_found(self, client, session, admin_headers):
        """A soft-deleted phase cannot be changed."""
        phase = factory_track_phase(session, is_deleted=True)

        response = client.put(f'{PHASES_URL}/{phase.id}', json={'enable_submit': True}, headers=admin_headers)

        assert response.status_code == HTTPStatus.NOT_FOUND

    @pytest.mark.parametrize('payload', [{}, {'enable_submit': 'true'}, {'enable_submit': 1}, {'enable_submit': None}])
    def test_rejects_anything_but_a_boolean(self, client, session, admin_headers, payload):
        """The body must contain a real boolean."""
        phase = _phase(session)

        response = client.put(f'{PHASES_URL}/{phase.id}', json=payload, headers=admin_headers)

        assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
