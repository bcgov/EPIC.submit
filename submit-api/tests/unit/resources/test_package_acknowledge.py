"""Resource tests for acknowledging a package through POST /api/packages/<id>/state.

On approval types A and B, acknowledging withdraws open update requests and accepts answered
ones, so the "Update Requested" badge goes and the package is locked for the proponent.
"""
from http import HTTPStatus
from unittest.mock import patch

import pytest
from faker import Faker

from submit_api.enums.package_type import PackageApprovalType
from submit_api.models import AccountProjectWork, PackageType
from submit_api.models.update_request import UpdateRequest, UpdateRequestStatus
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_account_model, factory_account_project_model, factory_auth_header, factory_package_model,
    factory_project_model, factory_track_phase, factory_track_work, factory_user_model, set_global_token_info,
    setup_authenticated_proponent)


fake = Faker()

STATE_URL = "/api/packages/{}/state"
ACTIVITY_URL = "/api/activity-logs/PACKAGE/{}"


@pytest.fixture(name="staff_headers")
def staff_headers_fixture(jwt, session):  # pylint: disable=unused-argument
    """Authorization headers of a staff user with full_access."""
    claims = TestJwtClaims.staff_admin_role
    set_global_token_info(claims)
    factory_user_model(auth_guid=claims["preferred_username"])
    return factory_auth_header(jwt=jwt, claims=claims)


@pytest.fixture(autouse=True)
def _no_email():
    """Skip building the acknowledgement email; its content is covered elsewhere."""
    with patch("submit_api.services.package_service.SubmitEmailQueueService") as email:
        yield email


def _work_package(session, approval_type, account_project=None):
    """Create a submitted work package of a new package type with the given approval type."""
    if account_project is None:
        account = factory_account_model(proponent_id=fake.random_int(100000, 999999))
        project = factory_project_model(name=fake.uuid4(), proponent_id=account.proponent_id)
        account_project = factory_account_project_model(account.id, project.id)
    project = account_project.project
    phase = factory_track_phase(session)
    work = factory_track_work(session, project.id, phase_id=phase.id)
    apw = AccountProjectWork.get_or_create(account_project.id, work.id)
    package_type = PackageType(
        name=f"PT {fake.uuid4()}", title="Title", versioning_enabled=False, approval_type=approval_type)
    session.add(package_type)
    session.flush()
    package = factory_package_model(account_project=account_project, status=["READY_FOR_ACKNOWLEDGEMENT"])
    package.account_project_work_id = apw.id
    package.type = package_type
    package.submitted_on = fake.date_time_this_year()
    session.flush()
    return package


def _update_request(session, package, status):
    """Create an active update request on the package."""
    user = factory_user_model(auth_guid=fake.uuid4())
    request = UpdateRequest(
        submission_package_id=package.id, submission_item_types=[1], created_by=user.auth_guid,
        reason="Please update", status=status, active=True)
    session.add(request)
    session.flush()
    # The package is already loaded in this test session; reload it so it sees the new request,
    # as a fresh API request would.
    session.expire(package)
    return request


def _acknowledge(client, package, headers):
    return client.post(STATE_URL.format(package.id), json={"status": "ACKNOWLEDGED"}, headers=headers)


@pytest.mark.parametrize("approval_type", [PackageApprovalType.A, PackageApprovalType.B])
def test_acknowledge_withdraws_open_update_request(client, session, staff_headers, approval_type):
    """The open request is withdrawn and the package no longer shows Update Requested."""
    package = _work_package(session, approval_type)
    request = _update_request(session, package, UpdateRequestStatus.OPEN.value)

    response = _acknowledge(client, package, staff_headers)

    assert response.status_code == HTTPStatus.OK
    body = response.get_json()
    assert "ACKNOWLEDGED" in body["status"]
    assert "UPDATE_REQUESTED" not in body["status"]
    assert body["update_requests"] == []
    session.refresh(request)
    assert request.status == UpdateRequestStatus.CLOSED.value
    assert request.active is False


def test_acknowledge_accepts_answered_update_request(client, session, staff_headers):
    """A request the proponent has answered is accepted."""
    package = _work_package(session, PackageApprovalType.B)
    request = _update_request(session, package, UpdateRequestStatus.PENDING_REVIEW.value)

    response = _acknowledge(client, package, staff_headers)

    assert response.status_code == HTTPStatus.OK
    session.refresh(request)
    assert request.status == UpdateRequestStatus.ACCEPTED.value
    assert request.active is False


def test_acknowledge_type_c_keeps_open_update_request(client, session, staff_headers):
    """Type C still needs its requests before approval, so they stay open."""
    package = _work_package(session, PackageApprovalType.C)
    request = _update_request(session, package, UpdateRequestStatus.OPEN.value)

    response = _acknowledge(client, package, staff_headers)

    assert response.status_code == HTTPStatus.OK
    session.refresh(request)
    assert request.status == UpdateRequestStatus.OPEN.value
    assert request.active is True


def test_acknowledge_queues_acknowledgement_email(client, session, staff_headers, _no_email):
    """The proponent is emailed once the package is acknowledged."""
    package = _work_package(session, PackageApprovalType.B)
    _update_request(session, package, UpdateRequestStatus.OPEN.value)

    _acknowledge(client, package, staff_headers)

    _no_email.queue_package_email.assert_called_once()


def test_activity_log_shows_acknowledged_submission_receipt(client, session, staff_headers):
    """The activity log reads "Acknowledged Submission Receipt"."""
    package = _work_package(session, PackageApprovalType.B)

    _acknowledge(client, package, staff_headers)
    response = client.get(ACTIVITY_URL.format(package.id), headers=staff_headers)

    assert response.status_code == HTTPStatus.OK
    assert "Acknowledged Submission Receipt" in [entry["action"] for entry in response.get_json()]


def _send_update_request(client, package, headers):
    return client.post(
        f"/api/packages/{package.id}/update-request",
        json={"submission_item_types": [1], "reason": "Please resubmit"},
        headers=headers,
    )


@pytest.mark.parametrize("approval_type", [PackageApprovalType.A, PackageApprovalType.B])
def test_update_request_refused_after_acknowledgement(client, session, staff_headers, approval_type):
    """An acknowledged Type A or B package is locked, so staff cannot send an update request."""
    package = _work_package(session, approval_type)
    _acknowledge(client, package, staff_headers)

    response = _send_update_request(client, package, staff_headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert "acknowledged" in response.get_json()["message"]
    session.expire(package)
    assert package.update_requests == []


@pytest.mark.parametrize("approval_type", [PackageApprovalType.A, PackageApprovalType.B])
def test_update_request_allowed_before_acknowledgement(client, session, staff_headers, approval_type):
    """Before acknowledgement, staff can still send an update request on Type A and B."""
    package = _work_package(session, approval_type)

    response = _send_update_request(client, package, staff_headers)

    assert response.status_code == HTTPStatus.CREATED
    assert [request["status"] for request in response.get_json()["update_requests"]] == [
        UpdateRequestStatus.OPEN.value]


def test_update_request_still_allowed_after_acknowledgement_for_type_c(client, session, staff_headers):
    """Type C keeps update requests after acknowledgement, until it is approved."""
    package = _work_package(session, PackageApprovalType.C)
    _acknowledge(client, package, staff_headers)

    response = _send_update_request(client, package, staff_headers)

    assert response.status_code == HTTPStatus.CREATED


@pytest.mark.parametrize("approval_type", [PackageApprovalType.A, PackageApprovalType.B])
def test_proponent_cannot_resubmit_acknowledged_package_with_stale_open_request(
        client, session, jwt, approval_type):
    """A type A or B package stays locked after acknowledgement, even if an update request is still open.

    This is the production case: an update request was sent to an acknowledged DPD, which let the
    proponent submit it again.
    """
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = _work_package(session, approval_type, account_project)
    package.status = ["ACKNOWLEDGED"]
    _update_request(session, package, UpdateRequestStatus.OPEN.value)

    response = client.post(STATE_URL.format(package.id), json={"status": "SUBMITTED"}, headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert "locked" in response.get_json()["message"]


def test_update_request_requires_authentication(client, session):
    """An anonymous request to create an update request is refused."""
    package = _work_package(session, PackageApprovalType.B)

    response = client.post(
        f"/api/packages/{package.id}/update-request",
        json={"submission_item_types": [1], "reason": "Please resubmit"},
    )

    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_update_request_for_missing_package_returns_not_found(client, session, staff_headers):
    """An unknown package id is a 404, not a server error."""
    response = client.post(
        "/api/packages/999999999/update-request",
        json={"submission_item_types": [1], "reason": "Please resubmit"},
        headers=staff_headers,
    )

    assert response.status_code in (HTTPStatus.NOT_FOUND, HTTPStatus.FORBIDDEN)


def test_acknowledge_requires_authentication(client, session):
    """An anonymous request is refused and the request stays open."""
    package = _work_package(session, PackageApprovalType.B)
    request = _update_request(session, package, UpdateRequestStatus.OPEN.value)

    response = client.post(STATE_URL.format(package.id), json={"status": "ACKNOWLEDGED"})

    assert response.status_code == HTTPStatus.UNAUTHORIZED
    session.refresh(request)
    assert request.status == UpdateRequestStatus.OPEN.value
