"""Resource tests for creating packages when package type names repeat across phase ranges."""
import uuid
from http import HTTPStatus

from submit_api.enums.package_type import PackageApprovalType
from submit_api.models.account_project_work import AccountProjectWork
from tests.utilities.factory_utils import (
    factory_account_project_model, factory_package_type, factory_project_model, factory_track_phase,
    factory_track_work, setup_authenticated_proponent)


def _unique(prefix):
    """Return a unique name so tests never collide on unique constraints."""
    return f'{prefix} {uuid.uuid4().hex[:8]}'


def _type(session, name, start=None, end=None):
    """Persist a package type with the given name and phases."""
    return factory_package_type(
        session, name=name, title=name, phases=[phase for phase in (start, end) if phase],
        versioning_enabled=False)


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

    response = _post(client, headers, account_project, type=name, phase_id=p4.id)

    assert response.status_code == HTTPStatus.CREATED
    assert response.json['type_id'] == second.id


def test_create_package_with_a_middle_phase_uses_that_row(client, session, jwt):
    """A phase between the start and the end phase selects the package type."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name = _unique('Multi phase')
    start, middle, end = (factory_track_phase(session) for _ in range(3))
    package_type = factory_package_type(session, name=name, phases=[start, middle, end], versioning_enabled=False)

    response = _post(client, headers, account_project, type=name, phase_id=middle.id)

    assert response.status_code == HTTPStatus.CREATED
    assert response.json['type_id'] == package_type.id


def test_create_package_resolves_by_work_in_a_middle_phase(client, session, jwt):
    """Without a phase id, a work in a middle phase still resolves the package type."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name = _unique('Multi phase work')
    start, middle, end = (factory_track_phase(session) for _ in range(3))
    package_type = factory_package_type(session, name=name, phases=[start, middle, end], versioning_enabled=False)
    link = _work_in_phase(session, account_project, middle)

    response = _post(client, headers, account_project, type=name, account_project_work_id=link.id)

    assert response.status_code == HTTPStatus.CREATED
    assert response.json['type_id'] == package_type.id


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


def test_create_package_with_unmapped_phase_is_bad_request(client, session, jwt):
    """A phase that is not mapped to the named package type returns 400 and creates nothing."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name, *_ = _same_name_types(session)
    unmapped = factory_track_phase(session)

    response = _post(client, headers, account_project, type=name, phase_id=unmapped.id)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert 'not available in this phase' in response.json['message']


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

    response = _post(client, headers, account_project, type='IPD', phase_id='abc')

    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


def _approval_type(session, name, approval_type, **fields):
    """Persist a phase-less package type with the given approval type."""
    return factory_package_type(
        session, name=name, title=name, approval_type=approval_type, versioning_enabled=False, **fields)


def test_create_named_submission_package_keeps_the_name_and_description(client, session, jwt):
    """An approval type A package type other than Additional Information is created with its name and description."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name = _unique('Documents related to Process Planning')
    package_type = _approval_type(session, name, PackageApprovalType.A)
    response = _post(
        client, headers, account_project, type=name, name='Round 2 documents', description='Draft plan, round 2')
    assert response.status_code == HTTPStatus.CREATED
    assert response.json['type_id'] == package_type.id
    assert response.json['name'] == 'Round 2 documents'
    assert response.json['description'] == 'Draft plan, round 2'


def test_create_named_submission_package_without_a_name_is_unprocessable(client, session, jwt):
    """An approval type A package needs a name from the proponent."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name = _unique('Documents related to Reviews')
    _approval_type(session, name, PackageApprovalType.A)
    response = _post(client, headers, account_project, type=name, name='   ')
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    assert 'name of your submission' in response.json['message']


def test_create_versioned_mandatory_type_a_package_without_a_name_is_unprocessable(client, session, jwt):
    """Versioning and the mandatory flag do not exempt a type A package from needing a name."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name = _unique('Draft documents')
    _approval_type(session, name, PackageApprovalType.A, mandatory=True)
    response = _post(client, headers, account_project, type=name, name='')
    assert response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY


def test_create_package_of_another_approval_type_does_not_need_a_name(client, session, jwt):
    """Types B and C keep their behaviour: the name is not checked."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name = _unique('Approval B')
    _approval_type(session, name, PackageApprovalType.B)
    response = _post(client, headers, account_project, type=name, name='')
    assert response.status_code == HTTPStatus.CREATED
