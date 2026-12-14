"""Resource tests for creating packages when package type names repeat across phase ranges."""
import uuid
from http import HTTPStatus

from submit_api.models import PackageType
from submit_api.models.account_project_work import AccountProjectWork
from tests.utilities.factory_utils import (
    factory_account_project_model, factory_project_model, factory_track_phase, factory_track_work,
    setup_authenticated_proponent)


def _unique(prefix):
    """Return a unique name so tests never collide on unique constraints."""
    return f'{prefix} {uuid.uuid4().hex[:8]}'


def _type(session, name, start=None, end=None):
    """Persist a package type with the given name and phases."""
    package_type = PackageType(
        name=name, title=name, start_phase_id=start.id if start else None, end_phase_id=end.id if end else None,
        versioning_enabled=False)
    session.add(package_type)
    session.flush()
    return package_type


def _work_in_phase(session, account_project, phase):
    """Persist a work in the phase and link it to the account project."""
    work = factory_track_work(session, account_project.project_id, phase_id=phase.id)
    link = AccountProjectWork(account_project_id=account_project.id, work_id=work.id)
    session.add(link)
    session.flush()
    return link


def _post(client, headers, account_project, **payload):
    """Post a create-package request."""
    return client.post(
        f'/api/packages/account-projects/{account_project.id}',
        json={'name': 'My package', 'metadata': {}, **payload}, headers=headers)


def _same_name_types(session):
    """Two same-name package types on separate phase pairs, plus the name."""
    name = _unique('Repeated')
    p1, p2, p3, p4 = (factory_track_phase(session) for _ in range(4))
    return name, (p1, p2), (p3, p4), _type(session, name, p1, p2), _type(session, name, p3, p4)


def test_create_package_with_phase_pair_uses_that_row(client, session, jwt):
    """The phase pair in the request selects the exact same-name package type."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name, _, (p3, p4), _, second = _same_name_types(session)

    response = _post(client, headers, account_project, type=name, start_phase_id=p3.id, end_phase_id=p4.id)

    assert response.status_code == HTTPStatus.CREATED
    assert response.json['type_id'] == second.id


def test_create_package_resolves_by_work_current_phase(client, session, jwt):
    """Without phase ids, the work's current phase picks the same-name row."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name, (p1, _), _, first, _ = _same_name_types(session)
    link = _work_in_phase(session, account_project, p1)

    response = _post(client, headers, account_project, type=name, account_project_work_id=link.id)

    assert response.status_code == HTTPStatus.CREATED
    assert response.json['type_id'] == first.id


def test_create_package_with_ambiguous_name_is_bad_request(client, session, jwt):
    """A repeated name with no phase information is refused and creates nothing."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name, *_ = _same_name_types(session)

    response = _post(client, headers, account_project, type=name)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert 'ambiguous' in response.json['message'].lower()


def test_create_package_with_unknown_phase_pair_is_bad_request(client, session, jwt):
    """A phase pair that does not belong to the named package type returns 400."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name, (p1, _), (_, p4), *_ = _same_name_types(session)

    response = _post(client, headers, account_project, type=name, start_phase_id=p1.id, end_phase_id=p4.id)

    assert response.status_code == HTTPStatus.BAD_REQUEST


def test_create_phase_less_package_with_unique_name(client, session, jwt):
    """A phase-less package type still resolves by its unique name."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name = _unique('Phase less')
    package_type = _type(session, name)

    response = _post(client, headers, account_project, type=name)

    assert response.status_code == HTTPStatus.CREATED
    assert response.json['type_id'] == package_type.id


def test_create_package_on_another_account_project_is_forbidden(client, session, jwt):
    """A proponent cannot create a package on an account project they do not belong to."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    other = factory_project_model(name=_unique('Other Project'))
    other_project = factory_account_project_model(account_project.account_id, other.id)
    name = _unique('Phase less')
    _type(session, name)

    response = _post(client, headers, other_project, type=name)

    assert response.status_code == HTTPStatus.FORBIDDEN


def test_create_package_requires_authentication(client, session):
    """An unauthenticated create request is rejected."""
    response = client.post('/api/packages/account-projects/1', json={'type': 'IPD'})

    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_create_package_with_invalid_phase_id_is_rejected(client, session, jwt):
    """A phase id that is not a number fails request validation."""
    headers, account_project = setup_authenticated_proponent(session, jwt)

    response = _post(client, headers, account_project, type='IPD', start_phase_id='abc')

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
