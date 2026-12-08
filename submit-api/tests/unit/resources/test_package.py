"""Test for package management."""
from http import HTTPStatus

import pytest
from faker import Faker

from submit_api.enums.package_type import PackageApprovalType
from submit_api.enums.role import RoleEnum
from submit_api.models.package import PackageStatus
from submit_api.models.user_role import UserRole
from submit_api.services.package_service import PackageService
from submit_api.utils.roles import EpicSubmitRole
from tests.utilities.factory_scenarios import TestJwtClaims, TestPackageScenarios
from tests.utilities.factory_utils import (
    create_proponent_with_role, factory_account_model, factory_account_project_model, factory_auth_header,
    factory_item_model, factory_package_model, factory_project_model, factory_user_model, setup_authenticated_proponent,
)

pytestmark = pytest.mark.usefixtures("approved_package_scenarios")


fake = Faker()


def test_create_package_as_project_admin(client, session, jwt):
    """Test creating a package with a user having PROJECT_ADMIN role."""
    headers, account_project = setup_authenticated_proponent(session, jwt)

    management_plan = TestPackageScenarios.get_payload()
    response = client.post(
        f"/api/packages/account-projects/{account_project.id}",
        json=management_plan,
        headers=headers,
    )

    assert response.status_code == 201
    assert_package_response_valid(response.json, account_project.id, management_plan)

    # Fetch back with GET and verify
    package_id = response.json["id"]
    get_response = client.get(f"/api/packages/{package_id}", headers=headers)
    assert get_response.status_code == HTTPStatus.OK
    assert_package_response_valid(get_response.json, account_project.id, management_plan)


@pytest.mark.parametrize("role", [RoleEnum.ACCOUNT_PRIMARY_ADMIN, RoleEnum.PROJECT_ADMIN])
def test_admin_can_version_an_existing_package_after_configuration_change(client, session, jwt, role):
    """Existing versioned packages retain the administrator flow after their type is reconfigured."""
    headers, project = setup_authenticated_proponent(session, jwt, role=role.value)
    package = PackageService.create_first_package(project.id, TestPackageScenarios.get_payload())
    package.type.versioning_enabled = False
    package.status = [PackageStatus.APPROVED]
    session.commit()

    response = client.post(f"/api/packages/{package.id}/versions", json={"package_id": package.id}, headers=headers)
    assert response.status_code == HTTPStatus.CREATED
    assert response.json["version"]["version"] == 2


@pytest.mark.parametrize("role", [EpicSubmitRole.MP_CREATE, EpicSubmitRole.FULL_ACCESS])
def test_staff_can_create_a_management_plan_version(client, session, jwt, role):
    """Staff with create access can request a new version before the plan reaches a terminal status."""
    _, project = setup_authenticated_proponent(session, jwt)
    package = PackageService.create_first_package(project.id, TestPackageScenarios.get_payload())
    claims = {**TestJwtClaims.staff_admin_role, "realm_access": {"roles": [role.value]}}
    factory_user_model(auth_guid=claims["preferred_username"], session=session)
    headers = factory_auth_header(jwt, claims)

    response = client.post(f"/api/packages/{package.id}/versions", json={"package_id": package.id}, headers=headers)
    assert response.status_code == HTTPStatus.CREATED
    assert response.json["version"]["version"] == 2


def test_submission_admin_can_version_an_eligible_package(client, session, jwt):
    """Resubmit an existing plan; the package creation and notification flow runs as usual."""
    headers, project = setup_authenticated_proponent(session, jwt, role=RoleEnum.SUBMISSION_ADMIN.value)
    create_proponent_with_role(session, auth_guid=fake.uuid4(), account_id=project.account_id,
                               account_project_id=project.id, role_name=RoleEnum.PROJECT_ADMIN.value)
    package = PackageService.create_first_package(project.id, TestPackageScenarios.get_payload())
    package.status = [PackageStatus.APPROVED]
    session.commit()

    mismatched = client.post("/api/packages/0/versions", json={"package_id": package.id}, headers=headers)
    assert mismatched.status_code == HTTPStatus.BAD_REQUEST

    url = f"/api/packages/{package.id}/versions"
    response = client.post(url, json={"package_id": package.id}, headers=headers)
    assert response.status_code == HTTPStatus.CREATED
    assert response.json["version"]["version"] == 2
    assert response.json["version"]["original_package_id"] == package.id
    assert client.post(url, json={"package_id": package.id}, headers=headers).status_code == HTTPStatus.BAD_REQUEST


def test_submission_admin_cannot_start_packages_or_perform_staff_actions(client, session, jwt):
    """Version permission does not grant generic create access on the same project."""
    headers, project = setup_authenticated_proponent(session, jwt, role=RoleEnum.SUBMISSION_ADMIN.value)
    package = factory_package_model(account_project=project, status=[PackageStatus.APPROVED])
    item = factory_item_model(package=package)
    first = client.post(f"/api/packages/account-projects/{project.id}", json=TestPackageScenarios.get_payload(),
                        headers=headers)
    assert first.status_code == HTTPStatus.FORBIDDEN
    review_url = f"/api/items/{item.id}/review"
    assert client.post(review_url, json={}, headers=headers).status_code == HTTPStatus.FORBIDDEN
    assert client.delete(review_url, headers=headers).status_code == HTTPStatus.FORBIDDEN
    note = client.post(f"/api/notes/submission-items/{item.id}", json={"note": "test"}, headers=headers)
    assert note.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.parametrize("other_entity", [False, True])
def test_version_permission_is_project_scoped(client, session, jwt, other_entity):
    """An assigned role grants no version access on another project in this or another account."""
    headers, assigned = setup_authenticated_proponent(session, jwt, role=RoleEnum.SUBMISSION_ADMIN.value)
    proponent_id = 5678 if other_entity else assigned.project.proponent_id
    account_id = factory_account_model(proponent_id).id if other_entity else assigned.account_id
    project = factory_project_model(name="Unassigned project", proponent_id=proponent_id)
    unassigned = factory_account_project_model(account_id, project.id)
    package = factory_package_model(account_project=unassigned, status=[PackageStatus.APPROVED])
    response = client.post(f"/api/packages/{package.id}/versions", json={"package_id": package.id}, headers=headers)
    assert response.status_code == HTTPStatus.FORBIDDEN


def test_specific_collaborator_cannot_version_assigned_package(client, session, jwt):
    """Contributing to a specific submission does not grant permission to create its next version."""
    headers, project = setup_authenticated_proponent(session, jwt, role=RoleEnum.SPECIFIC_SUBMISSION_CONTRIBUTOR.value)
    package = factory_package_model(account_project=project, status=[PackageStatus.APPROVED])
    role = UserRole.query.filter_by(account_project_id=project.id).one()
    role.original_package_ids = [package.id]
    session.commit()
    response = client.post(f"/api/packages/{package.id}/versions", json={"package_id": package.id}, headers=headers)
    assert response.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.parametrize("status,approval_type,versioning_enabled", [
    (PackageStatus.UNDER_REVIEW, None, True),
    (PackageStatus.APPROVED, PackageApprovalType.C, True),
    (PackageStatus.APPROVED, None, False),
])
def test_collaborator_version_eligibility(client, session, jwt, status, approval_type, versioning_enabled):
    """The API enforces package eligibility even when the caller has version permission."""
    headers, project = setup_authenticated_proponent(session, jwt, role=RoleEnum.SUBMISSION_ADMIN.value)
    package = factory_package_model(account_project=project, status=[status])
    package.type.approval_type = approval_type
    package.type.versioning_enabled = versioning_enabled
    session.commit()
    response = client.post(f"/api/packages/{package.id}/versions", json={"package_id": package.id}, headers=headers)
    assert response.status_code == HTTPStatus.BAD_REQUEST


def test_create_package_with_iem_type(client, session, jwt):
    """Test creating a package with type 'IEM Notification'."""
    headers, account_project = setup_authenticated_proponent(session, jwt)

    iem_payload = TestPackageScenarios.get_payload(type_name="IEM")
    response = client.post(
        f"/api/packages/account-projects/{account_project.id}",
        json=iem_payload,
        headers=headers,
    )

    assert response.status_code == 201
    assert_package_response_valid(response.json, account_project.id, iem_payload)


def test_create_package_with_invalid_type(client, session, jwt):
    """Test creating a package with an invalid type name returns 400 Bad Request."""
    headers, account_project = setup_authenticated_proponent(session, jwt)

    invalid_payload = TestPackageScenarios.get_payload(type_name="Invalid Type")
    response = client.post(
        f"/api/packages/account-projects/{account_project.id}",
        json=invalid_payload,
        headers=headers,
    )

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert "type" in response.json["message"].lower()


def test_get_package_by_id_success(client, session, jwt):
    """Test getting a package by ID returns the correct data."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_model(account_project=account_project)

    response = client.get(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    assert response.json["id"] == package.id
    assert response.json["name"] == package.name
    assert response.json["account_project_id"] == account_project.id
    assert response.json["status"] == [s.value for s in package.status]


def test_get_package_can_withdraw_false_when_not_submitted(client, session, jwt):
    """A package that was never submitted reports can_withdraw false."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_model(account_project=account_project)

    response = client.get(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    assert response.json["can_withdraw"] is False


def test_get_package_can_withdraw_true_when_acknowledged(client, session, jwt):
    """A submitted, acknowledged package reports can_withdraw true."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_model(account_project=account_project, status=["ACKNOWLEDGED"])
    package.submitted_on = Faker().date_time_this_year()
    session.add(package)
    session.commit()

    response = client.get(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    assert response.json["can_withdraw"] is True


def test_get_package_requires_authentication(client, session):
    """An unauthenticated request is rejected."""
    response = client.get("/api/packages/1")

    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_get_unknown_package_returns_not_found(client, session, jwt):
    """A package that does not exist returns 404."""
    headers, _ = setup_authenticated_proponent(session, jwt)

    response = client.get("/api/packages/999999", headers=headers)

    assert response.status_code in (HTTPStatus.NOT_FOUND, HTTPStatus.FORBIDDEN)


def test_withdraw_package_not_submitted_returns_bad_request(client, session, jwt):
    """Withdrawing a package that is not withdrawable is rejected with 400."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_model(account_project=account_project)

    response = client.post(f"/api/packages/{package.id}/withdraw", headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST


def assert_package_response_valid(response_json, account_project_id, expected_payload):
    """Assert key fields in the package creation response against the expected payload."""
    # Top-level fields
    assert response_json["name"] == expected_payload["name"]
    assert response_json["account_project_id"] == account_project_id
    assert response_json["status"] == ["NEW"]
    assert response_json["type"]["name"] == expected_payload["type"]

    # Main condition metadata (response uses 'meta', payload uses 'metadata')
    expected_main_condition = expected_payload["metadata"]["main_condition"]
    actual_main_condition = response_json["meta"]["main_condition"]

    assert actual_main_condition["condition_name"] == expected_main_condition["condition_name"]
    assert actual_main_condition["condition_number"] == expected_main_condition["condition_number"]
    assert actual_main_condition["plan_name"] == expected_main_condition["plan_name"]

    # Condition attributes
    expected_attrs = expected_main_condition["condition_attributes"]
    actual_attrs = actual_main_condition["condition_attributes"]

    assert actual_attrs["deliverable_name"] == expected_attrs["deliverable_name"]
    assert set(expected_attrs["parties_required_to_be_consulted"]).issubset(
        set(actual_attrs["parties_required_to_be_consulted"])
    )

    # Items check (if items are included in payload)
    if "items" in expected_payload:
        expected_item_types = {item["type"]["name"] for item in expected_payload["items"]}
        actual_item_types = {item["type"]["name"] for item in response_json["items"]}
        assert expected_item_types.issubset(actual_item_types)

    assert all(isinstance(item["sort_order"], int) for item in response_json["items"])
