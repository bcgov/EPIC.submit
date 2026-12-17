"""Resource-level tests for recording a package decision via the state endpoint.

Covers the Approve path carrying a Decision Date through the /state endpoint,
the schema deserialization of decision_date, and the unauthenticated case.
"""
from http import HTTPStatus
from unittest.mock import patch

from submit_api.exceptions import BadRequestError
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_auth_header,
    factory_package_model,
    factory_user_model,
)

STATE_URL = "/api/packages/{package_id}/state"
REFUSE_URL = "/api/packages/{package_id}/refuse"


def test_approve_state_passes_decision_date(client, session, jwt):
    """POST /state with APPROVED forwards the decision_date to the service (200)."""
    auth_guid = TestJwtClaims.staff_admin_role["preferred_username"]
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model()
    session.flush()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    payload = {"status": "APPROVED", "decision_date": "2026-01-15T00:00:00"}

    with patch(
        "submit_api.resources.package.PackageAccessControl.check_package_access"
    ), patch(
        "submit_api.resources.package.PackageService.update_package_state",
        return_value=package,
    ) as mock_update:
        response = client.post(
            STATE_URL.format(package_id=package.id),
            json=payload,
            headers=headers,
        )

    assert response.status_code == HTTPStatus.OK
    assert mock_update.called
    _, request_body = mock_update.call_args.args
    assert "decision_date" in request_body
    assert request_body["status"] == "APPROVED"


def test_approve_state_without_decision_date_still_succeeds(client, session, jwt):
    """decision_date is optional on the state endpoint (200)."""
    auth_guid = TestJwtClaims.staff_admin_role["preferred_username"]
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model()
    session.flush()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    payload = {"status": "APPROVED"}

    with patch(
        "submit_api.resources.package.PackageAccessControl.check_package_access"
    ), patch(
        "submit_api.resources.package.PackageService.update_package_state",
        return_value=package,
    ) as mock_update:
        response = client.post(
            STATE_URL.format(package_id=package.id),
            json=payload,
            headers=headers,
        )

    assert response.status_code == HTTPStatus.OK
    assert mock_update.called


def test_state_requires_authentication(client, session, jwt):
    """POST /state without a token is unauthorized (401)."""
    response = client.post(
        STATE_URL.format(package_id=1),
        json={"status": "APPROVED"},
    )
    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_accept_state_passes_status_and_decision_date(client, session, jwt):
    """POST /state with ACCEPTED forwards the status and decision_date to the service (200)."""
    auth_guid = TestJwtClaims.staff_admin_role["preferred_username"]
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model()
    session.flush()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    payload = {"status": "ACCEPTED", "decision_date": "2026-01-15T00:00:00"}

    with patch(
        "submit_api.resources.package.PackageAccessControl.check_package_access"
    ), patch(
        "submit_api.resources.package.PackageService.update_package_state",
        return_value=package,
    ) as mock_update:
        response = client.post(
            STATE_URL.format(package_id=package.id),
            json=payload,
            headers=headers,
        )

    assert response.status_code == HTTPStatus.OK
    _, request_body = mock_update.call_args.args
    assert request_body["status"] == "ACCEPTED"
    assert "decision_date" in request_body


def test_accept_state_service_error_returns_400(client, session, jwt):
    """A rejected acceptance (for example a future date) is returned as 400."""
    auth_guid = TestJwtClaims.staff_admin_role["preferred_username"]
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model()
    session.flush()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)

    with patch(
        "submit_api.resources.package.PackageAccessControl.check_package_access"
    ), patch(
        "submit_api.resources.package.PackageService.update_package_state",
        side_effect=BadRequestError("Decision Date cannot be in the future"),
    ):
        response = client.post(
            STATE_URL.format(package_id=package.id),
            json={"status": "ACCEPTED", "decision_date": "2999-01-01T00:00:00"},
            headers=headers,
        )

    assert response.status_code == HTTPStatus.BAD_REQUEST


def test_refuse_passes_decision_date_and_reason(client, session, jwt):
    """POST /refuse forwards the decision date and reason and returns the new package (201)."""
    auth_guid = TestJwtClaims.staff_admin_role["preferred_username"]
    factory_user_model(auth_guid=auth_guid)
    package = factory_package_model()
    session.flush()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    payload = {"decision_date": "2026-01-15T00:00:00", "reason": "Missing detail"}

    with patch(
        "submit_api.resources.package.PackageService.refuse_package",
        return_value=package,
    ) as mock_refuse:
        response = client.post(
            REFUSE_URL.format(package_id=package.id),
            json=payload,
            headers=headers,
        )

    assert response.status_code == HTTPStatus.CREATED
    assert mock_refuse.call_args.args[2] == "Missing detail"


def test_refuse_requires_authentication(client, session, jwt):
    """POST /refuse without a token is unauthorized (401)."""
    response = client.post(REFUSE_URL.format(package_id=1), json={})
    assert response.status_code == HTTPStatus.UNAUTHORIZED
