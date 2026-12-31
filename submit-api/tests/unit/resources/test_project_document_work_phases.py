"""Test the project document work phases resource."""
import copy
from http import HTTPStatus

from submit_api.models.account_project_work import AccountProjectWork
from submit_api.models.submission import SubmissionStatus
from submit_api.models.user import UserType
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_account_model, factory_account_project_model, factory_auth_header, factory_document_submission_model,
    factory_item_model, factory_package_model, factory_package_type, factory_project_with_proponent,
    factory_track_phase, factory_track_work, factory_user_model)


def _url(project_id):
    """Return the endpoint URL for a project."""
    return f"/api/projects/{project_id}/document-work-phases"


def _staff_headers(jwt, session):
    """Return auth headers for a staff user."""
    factory_user_model(auth_guid=TestJwtClaims.staff_admin_role["preferred_username"])
    session.flush()
    return factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)


def _submit_work_document(session, project, phase_label):
    """Create a submitted document on a work package whose package type has the given label."""
    account = factory_account_model(proponent_id=project.proponent_id)
    account_project = factory_account_project_model(account.id, project.id)
    work = factory_track_work(session, project.id, phase_id=factory_track_phase(session).id, title="EA Work")
    apw = AccountProjectWork(account_project_id=account_project.id, work_id=work.id, is_active=True)
    session.add(apw)
    session.flush()
    package_type = factory_package_type(session, phase_label=phase_label)
    package = factory_package_model(account_project=account_project, package_type_id=package_type.id)
    package.account_project_work_id = apw.id
    user = factory_user_model(auth_guid="doc-user-guid")
    submission = factory_document_submission_model(
        factory_item_model(package=package), created_by=user.auth_guid, status=SubmissionStatus.SUBMITTED)
    submission.root_submission_id = submission.id
    session.flush()
    return work


def test_get_document_work_phases_returns_label_per_work(client, session, jwt):
    """The endpoint lists the work and the label its documents were submitted for."""
    project = factory_project_with_proponent(has_approved_condition=True)
    work = _submit_work_document(session, project, "Pre-EA/Early Engagement")

    response = client.get(_url(project.id), headers=_staff_headers(jwt, session))

    assert response.status_code == HTTPStatus.OK
    assert response.get_json() == [
        {"work_id": work.id, "work_title": "EA Work", "phase": "Pre-EA/Early Engagement"}]


def test_get_document_work_phases_empty_without_documents(client, session, jwt):
    """A project without documents gets an empty list."""
    project = factory_project_with_proponent(has_approved_condition=True)

    response = client.get(_url(project.id), headers=_staff_headers(jwt, session))

    assert response.status_code == HTTPStatus.OK
    assert response.get_json() == []


def test_get_document_work_phases_unknown_project(client, session, jwt):
    """An unknown project returns 404."""
    response = client.get(_url(99999999), headers=_staff_headers(jwt, session))

    assert response.status_code == HTTPStatus.NOT_FOUND


def test_get_document_work_phases_requires_token(client):
    """A missing token is rejected."""
    assert client.get(_url(1)).status_code == HTTPStatus.UNAUTHORIZED


def test_get_document_work_phases_rejects_proponent_without_access(client, session, jwt):
    """A proponent with no role on the project cannot read its work phases."""
    claims = copy.deepcopy(TestJwtClaims.proponent_role.value)
    factory_user_model(auth_guid=claims["preferred_username"], user_type=UserType.PROPONENT)
    project = factory_project_with_proponent(has_approved_condition=True)
    factory_account_project_model(factory_account_model(proponent_id=project.proponent_id).id, project.id)
    session.flush()

    response = client.get(_url(project.id), headers=factory_auth_header(jwt=jwt, claims=claims))

    assert response.status_code == HTTPStatus.UNAUTHORIZED
