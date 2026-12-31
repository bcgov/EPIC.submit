"""Resource tests for the lock on a withdrawn package.

A withdrawn package is closed: staff cannot verify, acknowledge, approve, accept, refuse or send
update requests on it, and both sides keep seeing it as Withdrawn.
"""
from http import HTTPStatus
from unittest.mock import patch

import pytest
from faker import Faker

from submit_api.enums.package_type import PackageApprovalType, PackageTypeEnum
from submit_api.models import AccountProjectWork, PackageType
from submit_api.models.submission import SubmissionStatus
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_account_model, factory_account_project_model, factory_auth_header, factory_document_submission_model,
    factory_item_model, factory_package_model, factory_project_model, factory_track_phase, factory_track_work,
    factory_user_model, set_global_token_info)


fake = Faker()

STATE_URL = "/api/packages/{}/state"
REFUSE_URL = "/api/packages/{}/refuse"
UPDATE_REQUEST_URL = "/api/packages/{}/update-request"
SUBMISSION_STATUS_URL = "/api/submissions/{}/status"
WITHDRAWN_MESSAGE = "withdrawn"


@pytest.fixture(name="staff_headers")
def staff_headers_fixture(jwt, session):  # pylint: disable=unused-argument
    """Authorization headers of a staff user with full_access."""
    claims = TestJwtClaims.staff_admin_role
    set_global_token_info(claims)
    factory_user_model(auth_guid=claims["preferred_username"])
    return factory_auth_header(jwt=jwt, claims=claims)


@pytest.fixture(autouse=True)
def _no_email():
    """Skip building emails; their content is covered elsewhere."""
    with patch("submit_api.services.package_service.SubmitEmailQueueService") as email:
        yield email


def _package(session, approval_type, status, type_name=None):
    """Create a submitted work package of a new package type, holding the given status."""
    account = factory_account_model(proponent_id=fake.random_int(100000, 999999))
    project = factory_project_model(name=fake.uuid4(), proponent_id=account.proponent_id)
    account_project = factory_account_project_model(account.id, project.id)
    phase = factory_track_phase(session)
    work = factory_track_work(session, project.id, phase_id=phase.id)
    apw = AccountProjectWork.get_or_create(account_project.id, work.id)
    package_type = PackageType(
        name=type_name or f"PT {fake.uuid4()}", title="Title", versioning_enabled=True, approval_type=approval_type)
    session.add(package_type)
    session.flush()
    package = factory_package_model(account_project=account_project, status=status)
    package.account_project_work_id = apw.id
    package.type = package_type
    package.submitted_on = fake.date_time_this_year()
    session.flush()
    return package


def _document(package, status=SubmissionStatus.SUBMITTED):
    """Create an item on the package holding one document submission."""
    item = factory_item_model(package=package, item_type_id=1)
    uploader = factory_user_model(auth_guid=fake.uuid4())
    return factory_document_submission_model(item, created_by=uploader.auth_guid, status=status)


def _post_state(client, package, headers, **body):
    return client.post(STATE_URL.format(package.id), json=body, headers=headers)


class TestStaffCannotActOnWithdrawnPackage:
    """Every staff action on a withdrawn package is refused and the status is left alone."""

    @pytest.mark.parametrize("status", ["VERIFIED", "ACKNOWLEDGED"])
    def test_verify_and_acknowledge_a_document_are_refused(self, client, session, staff_headers, status):
        """A document of a withdrawn package cannot be verified or acknowledged."""
        package = _package(session, PackageApprovalType.B, ["WITHDRAWN"])
        submission = _document(package)

        response = client.patch(
            SUBMISSION_STATUS_URL.format(submission.id), json={"status": status}, headers=staff_headers)

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert WITHDRAWN_MESSAGE in response.get_data(as_text=True)

    def test_acknowledge_the_package_is_refused(self, client, session, staff_headers):
        """Acknowledging cannot turn a withdrawn package into an acknowledged one."""
        package = _package(session, PackageApprovalType.B, ["WITHDRAWN"])

        response = _post_state(client, package, staff_headers, status="ACKNOWLEDGED")

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert WITHDRAWN_MESSAGE in response.get_data(as_text=True)

    def test_approve_a_type_c_package_is_refused(self, client, session, staff_headers):
        """Approving cannot turn a withdrawn package into an approved one."""
        package = _package(session, PackageApprovalType.C, ["WITHDRAWN"])

        response = _post_state(client, package, staff_headers, status="APPROVED", decision_date="2026-01-01T00:00:00")

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert WITHDRAWN_MESSAGE in response.get_data(as_text=True)

    def test_accept_a_revised_application_is_refused(self, client, session, staff_headers):
        """Accepting cannot turn a withdrawn Revised Application into an accepted one."""
        package = _package(
            session, PackageApprovalType.C, ["WITHDRAWN"], type_name=PackageTypeEnum.REVISED_APPLICATION.value)

        response = _post_state(client, package, staff_headers, status="ACCEPTED", decision_date="2026-01-01T00:00:00")

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert WITHDRAWN_MESSAGE in response.get_data(as_text=True)

    def test_refuse_a_revised_application_is_refused(self, client, session, staff_headers):
        """Not accepting a withdrawn Revised Application is refused too."""
        package = _package(
            session, PackageApprovalType.C, ["WITHDRAWN"], type_name=PackageTypeEnum.REVISED_APPLICATION.value)

        response = client.post(
            REFUSE_URL.format(package.id), json={"decision_date": "2026-01-01T00:00:00", "reason": "x"},
            headers=staff_headers)

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert WITHDRAWN_MESSAGE in response.get_data(as_text=True)

    def test_update_request_is_refused(self, client, session, staff_headers):
        """Staff cannot send an update request on a withdrawn package."""
        package = _package(session, PackageApprovalType.B, ["WITHDRAWN"])

        response = client.post(
            UPDATE_REQUEST_URL.format(package.id), json={"submission_item_types": [1], "reason": "x"},
            headers=staff_headers)

        assert response.status_code == HTTPStatus.BAD_REQUEST
        assert WITHDRAWN_MESSAGE in response.get_data(as_text=True)


class TestStaffCanStillActOnPackageThatIsNotWithdrawn:
    """The lock only applies to withdrawn packages."""

    def test_verify_a_document_on_a_submitted_package(self, client, session, staff_headers):
        """A document of a submitted package can be verified."""
        package = _package(session, PackageApprovalType.B, ["SUBMITTED"])
        submission = _document(package)

        response = client.patch(
            SUBMISSION_STATUS_URL.format(submission.id), json={"status": "VERIFIED"}, headers=staff_headers)

        assert response.status_code == HTTPStatus.OK

    def test_acknowledge_a_submitted_package(self, client, session, staff_headers):
        """A package that is not withdrawn can still be acknowledged."""
        package = _package(session, PackageApprovalType.B, ["READY_FOR_ACKNOWLEDGEMENT"])

        response = _post_state(client, package, staff_headers, status="ACKNOWLEDGED")

        assert response.status_code == HTTPStatus.OK
        assert "ACKNOWLEDGED" in response.get_json()["status"]


class TestAuthenticationAndMissingPackage:
    """The lock does not change who may call the endpoints."""

    def test_acknowledge_requires_authentication(self, client, session):
        """An anonymous request is refused."""
        package = _package(session, PackageApprovalType.B, ["WITHDRAWN"])

        response = client.post(STATE_URL.format(package.id), json={"status": "ACKNOWLEDGED"})

        assert response.status_code == HTTPStatus.UNAUTHORIZED

    def test_verify_requires_authentication(self, client, session):
        """An anonymous request to verify a document is refused."""
        submission = _document(_package(session, PackageApprovalType.B, ["WITHDRAWN"]))

        response = client.patch(SUBMISSION_STATUS_URL.format(submission.id), json={"status": "VERIFIED"})

        assert response.status_code == HTTPStatus.UNAUTHORIZED

    def test_update_request_for_missing_package(self, client, session, staff_headers):
        """An unknown package is not found, not a server error."""
        response = client.post(
            UPDATE_REQUEST_URL.format(999999999), json={"submission_item_types": [1], "reason": "x"},
            headers=staff_headers)

        assert response.status_code in (HTTPStatus.NOT_FOUND, HTTPStatus.FORBIDDEN)
