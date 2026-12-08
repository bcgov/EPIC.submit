"""Test for package management."""
from http import HTTPStatus

import pytest
from faker import Faker

from submit_api.enums.role import RoleEnum
from submit_api.models.account_project_work import AccountProjectWork
from submit_api.models.package import PackageStatus
from submit_api.services.package_service import PackageService
from tests.utilities.factory_scenarios import TestPackageScenarios
from tests.utilities.factory_utils import (
    create_proponent_with_role, factory_account_project_model, factory_item_model, factory_package_model,
    factory_project_model, factory_track_phase, factory_track_work, setup_authenticated_proponent,
)


fake = Faker()


@pytest.mark.parametrize("role", [RoleEnum.PROJECT_ADMIN, RoleEnum.SUBMISSION_ADMIN])
def test_create_package_on_assigned_project(client, session, jwt, role):
    """Project administrators and all-submissions collaborators can start a package."""
    headers, account_project = setup_authenticated_proponent(session, jwt, role=role.value)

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


def test_submission_admin_can_version_an_eligible_package(client, session, jwt):
    """Resubmit an existing plan; the package creation and notification flow runs as usual."""
    headers, project = setup_authenticated_proponent(session, jwt, role=RoleEnum.SUBMISSION_ADMIN.value)
    create_proponent_with_role(session, auth_guid=fake.uuid4(), account_id=project.account_id,
                               account_project_id=project.id, role_name=RoleEnum.PROJECT_ADMIN.value)
    package = PackageService.create_first_package(project.id, TestPackageScenarios.get_payload())
    package.status = [PackageStatus.APPROVED]
    session.commit()

    url = f"/api/packages/{package.id}/versions"
    response = client.post(url, json={"package_id": package.id}, headers=headers)
    assert response.status_code == HTTPStatus.CREATED
    assert response.json["version"]["version"] == 2
    assert response.json["version"]["original_package_id"] == package.id
    assert client.post(url, json={"package_id": package.id}, headers=headers).status_code == HTTPStatus.BAD_REQUEST


def test_submission_admin_cannot_perform_staff_actions(client, session, jwt):
    """Creating packages does not grant access to staff reviews or notes."""
    headers, project = setup_authenticated_proponent(session, jwt, role=RoleEnum.SUBMISSION_ADMIN.value)
    package = factory_package_model(account_project=project, status=[PackageStatus.APPROVED])
    item = factory_item_model(package=package)
    review_url = f"/api/items/{item.id}/review"
    assert client.post(review_url, json={}, headers=headers).status_code == HTTPStatus.FORBIDDEN
    assert client.delete(review_url, headers=headers).status_code == HTTPStatus.FORBIDDEN
    note = client.post(f"/api/notes/submission-items/{item.id}", json={"note": "test"}, headers=headers)
    assert note.status_code == HTTPStatus.FORBIDDEN


@pytest.mark.parametrize("same_project,expected", [(True, HTTPStatus.CREATED), (False, HTTPStatus.BAD_REQUEST)])
def test_submission_admin_can_only_link_work_from_the_package_project(client, session, jwt, same_project, expected):
    """The package and the selected work must belong to the same project."""
    headers, assigned = setup_authenticated_proponent(session, jwt, role=RoleEnum.SUBMISSION_ADMIN.value)
    work_project = assigned
    if not same_project:
        other = factory_project_model(name="Other project", proponent_id=assigned.project.proponent_id)
        work_project = factory_account_project_model(assigned.account_id, other.id)
    phase = factory_track_phase(session)
    work = factory_track_work(session, work_project.project_id, phase_id=phase.id)
    link = AccountProjectWork.get_or_create(work_project.id, work.id)
    payload = {**TestPackageScenarios.get_payload(), "account_project_work_id": link.id}
    response = client.post(f"/api/packages/account-projects/{assigned.id}", json=payload, headers=headers)
    assert response.status_code == expected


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
