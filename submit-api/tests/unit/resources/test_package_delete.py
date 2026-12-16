"""DELETE /api/packages/<id> soft deletes unsubmitted Type A packages."""
from datetime import datetime, timezone
from http import HTTPStatus

from submit_api.enums.package_type import PackageApprovalType
from submit_api.enums.role import RoleEnum
from submit_api.models.activity_log import ActivityLog
from submit_api.models.package import Package
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_account_model, factory_account_project_model, factory_auth_header, factory_package_of_type,
    factory_project_model, factory_user_model, setup_authenticated_proponent)


def _reload(session, package_id):
    """Return the package as stored."""
    session.expire_all()
    return Package.find_by_id(package_id)


def test_delete_unsubmitted_type_a_returns_no_content(client, session, jwt):
    """An unsubmitted Type A package is soft deleted and the deletion is logged."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project)

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.NO_CONTENT
    assert _reload(session, package.id).is_deleted is True
    assert ActivityLog.query.filter_by(entity_id=package.id, action="Package Deleted").count() == 1


def test_delete_submitted_package_returns_bad_request(client, session, jwt):
    """A submitted package cannot be deleted."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project, submitted_on=datetime.now(timezone.utc))

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert _reload(session, package.id).is_deleted is False


def test_delete_type_b_package_returns_bad_request(client, session, jwt):
    """A Type B package cannot be deleted."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project, approval_type=PackageApprovalType.B)

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert _reload(session, package.id).is_deleted is False


def test_delete_report_package_returns_bad_request(client, session, jwt):
    """A report package is Type A but cannot be deleted."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project, name="Report")

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert _reload(session, package.id).is_deleted is False


def test_delete_without_create_package_returns_forbidden(client, session, jwt):
    """A user who cannot start submissions in the project cannot delete."""
    headers, account_project = setup_authenticated_proponent(
        session, jwt, role=RoleEnum.SPECIFIC_SUBMISSION_CONTRIBUTOR.value)
    package = factory_package_of_type(account_project)

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    assert _reload(session, package.id).is_deleted is False


def test_delete_package_of_other_account_returns_forbidden(client, session, jwt):
    """A user cannot delete a package in a project they do not belong to."""
    headers, _ = setup_authenticated_proponent(session, jwt)
    other_account = factory_account_model(proponent_id=5678)
    other_account_project = factory_account_project_model(
        other_account.id, factory_project_model(name="Other Project", proponent_id=5678).id)
    package = factory_package_of_type(other_account_project)

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    assert _reload(session, package.id).is_deleted is False


def test_delete_archived_package_returns_conflict(client, session, jwt):
    """An archived package rejects the delete like any other change."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project, archived_on=datetime.now(timezone.utc))

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.CONFLICT
    assert _reload(session, package.id).is_deleted is False


def test_delete_twice_returns_not_found(client, session, jwt):
    """A second delete of the same package is a 404."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project)
    client.delete(f"/api/packages/{package.id}", headers=headers)

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.NOT_FOUND


def test_staff_cannot_delete_package(client, session, jwt):
    """EAO staff cannot delete a Regulated Party's draft, whatever their roles."""
    factory_user_model(auth_guid=TestJwtClaims.staff_admin_role['preferred_username'])
    _, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project)
    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)

    response = client.delete(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert _reload(session, package.id).is_deleted is False


def test_submit_after_delete_returns_not_found(client, session, jwt):
    """A stale tab cannot submit a package that was deleted."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project)
    client.delete(f"/api/packages/{package.id}", headers=headers)

    response = client.post(f"/api/packages/{package.id}/state", json={"status": "SUBMITTED"}, headers=headers)

    assert response.status_code == HTTPStatus.NOT_FOUND
