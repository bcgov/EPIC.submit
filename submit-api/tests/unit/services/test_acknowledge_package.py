"""Unit tests for how acknowledging a package resolves its update requests.

Acknowledgement is the final review action for approval types A and B: open update requests
are withdrawn and answered ones accepted, so the package is locked for the proponent.
Type C keeps its requests open until approval.
"""
from contextlib import contextmanager
from unittest.mock import Mock, patch

import pytest

from submit_api.enums.package_type import PackageApprovalType
from submit_api.exceptions import BadRequestError
from submit_api.models.package_type import PackageType
from submit_api.models.update_request import UpdateRequestStatus, UpdateRequestType
from submit_api.services.package_service import PackageService


@pytest.fixture(autouse=True)
def _mock_current_app():
    """Patch current_app so service logger calls work without an app context."""
    with patch('submit_api.services.package_service.current_app', new=Mock()):
        yield


@contextmanager
def _fake_session_scope():
    """Yield a mock session that behaves like the real session_scope contextmanager."""
    yield Mock()


def _update_request(status, active=True):
    """Build a mock update request with the given status."""
    request = Mock()
    request.status = status
    request.active = active
    request.type = UpdateRequestType.UPDATE
    return request


def _package(approval_type, update_requests):
    """Build a mock work package of the given approval type holding the update requests."""
    package = Mock()
    package.id = 1
    package.account_project_work_id = 10
    package.type = PackageType(approval_type=approval_type, versioning_enabled=True)
    package.type.name = 'DPD'
    package.items = []
    package.update_requests = update_requests
    package.status = []
    return package


@pytest.fixture(name="acknowledge")
def acknowledge_fixture():
    """Return a callable that acknowledges the given package with DB, auth and email patched out."""
    with patch('submit_api.services.package_service.session_scope', _fake_session_scope), \
            patch('submit_api.services.package_service.authorization.require_acknowledge_access'), \
            patch('submit_api.services.package_service.ActivityLogService.log_activity'), \
            patch('submit_api.services.package_service.SubmitEmailQueueService') as email, \
            patch.object(PackageService, 'get_package_by_id') as get_package:
        def _acknowledge(package):
            get_package.return_value = package
            return PackageService.acknowledge_package(package.id)
        _acknowledge.email = email
        yield _acknowledge


class TestClosesUpdateRequestsOnAcknowledgement:
    """Which approval types resolve their update requests on acknowledgement."""

    @pytest.mark.parametrize("approval_type", [PackageApprovalType.A, PackageApprovalType.B])
    def test_type_a_and_b_close_requests(self, approval_type):
        """Acknowledgement is final for types A and B."""
        assert PackageType(approval_type=approval_type).closes_update_requests_on_acknowledgement is True

    @pytest.mark.parametrize("approval_type", [PackageApprovalType.C, None])
    def test_type_c_and_untyped_keep_requests(self, approval_type):
        """Type C still needs its requests before approval, and untyped packages are not acknowledged."""
        assert PackageType(approval_type=approval_type).closes_update_requests_on_acknowledgement is False


class TestResolveUpdateRequestsOnAcknowledge:
    """Acknowledging a Type A or B package withdraws or accepts every active update request."""

    @pytest.mark.parametrize("approval_type", [PackageApprovalType.A, PackageApprovalType.B])
    def test_withdraws_open_request(self, acknowledge, approval_type):
        """An open request is withdrawn, the same as staff withdrawing it."""
        request = _update_request(UpdateRequestStatus.OPEN.value)

        acknowledge(_package(approval_type, [request]))

        assert request.status == UpdateRequestStatus.CLOSED.value
        assert request.active is False

    def test_accepts_pending_review_request(self, acknowledge):
        """A request the proponent has answered is accepted."""
        request = _update_request(UpdateRequestStatus.PENDING_REVIEW.value)

        acknowledge(_package(PackageApprovalType.B, [request]))

        assert request.status == UpdateRequestStatus.ACCEPTED.value
        assert request.active is False

    def test_type_c_keeps_open_request(self, acknowledge):
        """Type C keeps open requests so the proponent can still answer them before approval."""
        request = _update_request(UpdateRequestStatus.OPEN.value)

        acknowledge(_package(PackageApprovalType.C, [request]))

        assert request.status == UpdateRequestStatus.OPEN.value
        assert request.active is True

    def test_leaves_resolved_requests_alone(self):
        """Requests already accepted or withdrawn are not touched."""
        session = Mock()
        accepted = _update_request(UpdateRequestStatus.ACCEPTED.value)
        package = Mock(update_requests=[accepted])

        PackageService._resolve_update_requests_on_acknowledge(package, session)

        assert accepted.status == UpdateRequestStatus.ACCEPTED.value
        assert accepted.active is True
        session.add.assert_not_called()

    def test_still_sends_acknowledgement_email(self, acknowledge):
        """The proponent still gets the acknowledgement email after requests are withdrawn."""
        acknowledge(_package(PackageApprovalType.B, [_update_request(UpdateRequestStatus.OPEN.value)]))

        acknowledge.email.queue_package_email.assert_called_once()

    def test_unsupported_type_raises_without_touching_requests(self, acknowledge):
        """A package type without an approval workflow cannot be acknowledged."""
        request = _update_request(UpdateRequestStatus.OPEN.value)

        with pytest.raises(BadRequestError, match="does not support acknowledgement"):
            acknowledge(_package(None, [request]))

        assert request.status == UpdateRequestStatus.OPEN.value
