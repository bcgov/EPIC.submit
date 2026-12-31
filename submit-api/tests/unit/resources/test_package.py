"""Test for package management."""
from http import HTTPStatus

import pytest
from faker import Faker

from tests.utilities.factory_scenarios import TestPackageScenarios
from tests.utilities.factory_utils import factory_package_model, setup_authenticated_proponent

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


def test_staff_get_work_package_reports_active_assignment(client, session, jwt):
    """Assigned w_view staff can read a work package, and the response flags the assignment."""
    from submit_api.utils.roles import EpicSubmitRole
    from tests.unit.resources.test_submission_status import _assigned_work_staff, _work_package
    package, work = _work_package(session)
    headers = _assigned_work_staff(session, jwt, [EpicSubmitRole.EAO_VIEW.value, EpicSubmitRole.W_VIEW.value], work)

    response = client.get(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    assert response.json["has_work_assignment"] is True


def test_staff_get_work_package_without_assignment_is_forbidden(client, session, jwt):
    """w_view staff who are not assigned to the package's work get 403."""
    from submit_api.utils.roles import EpicSubmitRole
    from tests.unit.resources.test_submission_status import _staff, _work_package
    package, _ = _work_package(session)
    headers, _ = _staff(session, jwt, [EpicSubmitRole.EAO_VIEW.value, EpicSubmitRole.W_VIEW.value],
                        staff_profile=True)

    response = client.get(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.FORBIDDEN


def test_staff_get_non_work_package_has_no_assignment(client, session, jwt):
    """A package outside a work reports has_work_assignment false."""
    from submit_api.utils.roles import EpicSubmitRole
    from tests.unit.resources.test_submission_status import _package, _staff
    package = _package(session)
    headers, _ = _staff(session, jwt, [EpicSubmitRole.EAO_VIEW.value], staff_profile=True)

    response = client.get(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    assert response.json["has_work_assignment"] is False
