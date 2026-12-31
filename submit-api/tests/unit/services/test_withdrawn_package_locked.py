"""Unit tests for the lock on a withdrawn package.

A withdrawn package is closed: staff can no longer verify, acknowledge, approve, accept, refuse,
review it or send update requests, and its Withdrawn status is never overwritten.
"""
from contextlib import contextmanager
from datetime import datetime
from unittest.mock import MagicMock, Mock, patch

import pytest

import submit_api.services.package_service as package_service_module
from submit_api.exceptions import BadRequestError
from submit_api.models.package import Package, PackageStatus
from submit_api.services.package_service import PackageService
from submit_api.services.submission import SubmissionService


WITHDRAWN_MESSAGE = "has been withdrawn"


@pytest.fixture(autouse=True)
def _mock_current_app():
    """Patch current_app so service logger calls work without an app context."""
    with patch.object(package_service_module, "current_app", MagicMock()):
        yield


@contextmanager
def _fake_session_scope():
    """Yield a mock session that behaves like the real session_scope contextmanager."""
    yield MagicMock()


def _package(status):
    """Build a real, submitted Package model holding the given status."""
    package = Package(status=status, submitted_on=datetime(2026, 1, 1))
    package.id = 1
    return package


@pytest.fixture(name="serve")
def serve_fixture():
    """Make every package lookup return the package under test, with auth and the DB patched out."""
    with patch.object(package_service_module, "session_scope", _fake_session_scope), \
            patch.object(package_service_module.authorization, "require_acknowledge_access"), \
            patch.object(package_service_module.authorization, "require_team_lead_access"), \
            patch.object(package_service_module.authorization, "has_access_to_package"), \
            patch.object(PackageService, "get_package_by_id") as get_package:
        def _serve(package):
            get_package.return_value = package
            return package
        yield _serve


class TestStaffDecisionsOnWithdrawnPackage:
    """Acknowledge, approve, accept and refuse are refused on a withdrawn package."""

    @pytest.mark.parametrize("action", [
        lambda: PackageService.acknowledge_package(1),
        lambda: PackageService.approve_package(1),
        lambda: PackageService.accept_package(1, decision_date="2026-01-01"),
        lambda: PackageService.refuse_package(1, decision_date="2026-01-01"),
    ], ids=["acknowledge", "approve", "accept", "refuse"])
    def test_decision_is_refused_and_status_kept(self, serve, action):
        """The action raises before changing anything, so the package stays Withdrawn."""
        package = serve(_package([PackageStatus.WITHDRAWN]))

        with pytest.raises(BadRequestError, match=WITHDRAWN_MESSAGE):
            action()

        assert package.status == [PackageStatus.WITHDRAWN]

    def test_acknowledge_still_works_on_a_package_that_is_not_withdrawn(self, serve):
        """The guard only blocks withdrawn packages: an unsupported type still fails on its own rule."""
        package = serve(_package([PackageStatus.READY_FOR_ACKNOWLEDGEMENT]))
        package.type = Mock(approval_type=None)

        with pytest.raises(BadRequestError, match="does not support acknowledgement"):
            PackageService.acknowledge_package(1)


class TestReviewOnWithdrawnPackage:
    """Starting a review or consultation check is refused on a withdrawn package."""

    @pytest.mark.parametrize("action", [PackageService.start_review, PackageService.start_cr_check],
                             ids=["start_review", "start_cr_check"])
    def test_review_is_refused(self, serve, action):
        """No review can start on a withdrawn package."""
        serve(_package([PackageStatus.WITHDRAWN]))

        with pytest.raises(BadRequestError, match=WITHDRAWN_MESSAGE):
            action(1)


class TestUpdateRequestsOnWithdrawnPackage:
    """No update request can be created, accepted, withdrawn or annotated on a withdrawn package."""

    def test_create_update_request_is_refused(self, serve):
        """Staff cannot send an update request on a withdrawn package."""
        serve(_package([PackageStatus.WITHDRAWN]))

        with pytest.raises(BadRequestError, match=WITHDRAWN_MESSAGE):
            PackageService.create_update_request(1, {"submission_item_types": [1], "reason": "x"})

    def test_create_update_request_still_allowed_when_not_withdrawn(self, serve):
        """A submitted package that is not withdrawn passes the update request validation."""
        package = serve(_package([PackageStatus.SUBMITTED]))
        package.type = Mock(locks_on_acknowledgement=False)

        with patch.object(Package, "ensure_not_archived"):
            assert PackageService._get_and_validate_package_for_update_request(1) is package

    def test_accept_update_request_is_refused(self, serve):
        """An update request on a withdrawn package cannot be accepted."""
        serve(_package([PackageStatus.WITHDRAWN]))

        with patch.object(package_service_module.UpdateRequestModel, "find_by_id", return_value=Mock()):
            with pytest.raises(BadRequestError, match=WITHDRAWN_MESSAGE):
                PackageService.accept_update_request(1, 5)

    def test_withdraw_update_request_is_refused(self, serve):
        """An update request on a withdrawn package cannot be withdrawn."""
        serve(_package([PackageStatus.WITHDRAWN]))

        with patch.object(package_service_module.UpdateRequestModel, "find_by_id", return_value=Mock()):
            with pytest.raises(BadRequestError, match=WITHDRAWN_MESSAGE):
                PackageService.withdraw_update_request(1, 5)

    @pytest.mark.parametrize("action", [PackageService.create_update_request_note,
                                        PackageService.update_update_request_note],
                             ids=["create_note", "update_note"])
    def test_note_is_refused(self, serve, action):
        """No note can be added to or edited on an update request of a withdrawn package."""
        serve(_package([PackageStatus.WITHDRAWN]))

        with pytest.raises(BadRequestError, match=WITHDRAWN_MESSAGE):
            action(1, 5, {"note": "hello"})


class TestVerifyOnWithdrawnPackage:
    """A document of a withdrawn package cannot be verified, acknowledged or un-verified."""

    @pytest.mark.parametrize("status", ["VERIFIED", "ACKNOWLEDGED", "SUBMITTED"])
    def test_status_change_is_refused(self, status):
        """The document keeps its status and the package keeps Withdrawn."""
        package = _package([PackageStatus.WITHDRAWN])
        submission = Mock()
        submission.status = "SUBMITTED"
        submission.item.package = package

        with patch("submit_api.services.submission.session_scope", _fake_session_scope), \
                patch.object(SubmissionService, "get_submission_by_id", return_value=submission):
            with pytest.raises(BadRequestError, match=WITHDRAWN_MESSAGE):
                SubmissionService.update_submission_status(10, status)

        assert submission.status == "SUBMITTED"
        assert package.status == [PackageStatus.WITHDRAWN]
