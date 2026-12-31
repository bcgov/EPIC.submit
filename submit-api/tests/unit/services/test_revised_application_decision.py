"""Unit tests for the EA Revised Application Accepted / Not Accepted decision.

Covers accepting and not accepting the package (status, locked items, history entry, decision date),
the error paths, that no email is queued, and that the IPD Not Approved path is unchanged.
"""
from contextlib import contextmanager
from datetime import datetime, timedelta, UTC
from unittest.mock import Mock, patch

import pytest

from submit_api.enums.activity_type import ActivityActionType, VisibilityTypeEnum
from submit_api.enums.item_status import ItemStatus
from submit_api.enums.package_type import PackageApprovalType, PackageTypeEnum
from submit_api.exceptions import BadRequestError
from submit_api.models.package import PackageStatus
from submit_api.models.user import UserType
from submit_api.services.package_service import PackageService

REVISED_APPLICATION = PackageTypeEnum.REVISED_APPLICATION.value
PAST_DATE = datetime(2026, 1, 15)


@pytest.fixture(autouse=True)
def _mock_current_app():
    """Patch current_app so service logger calls work without an app context."""
    with patch("submit_api.services.package_service.current_app", new=Mock()):
        yield


@contextmanager
def _fake_session_scope():
    """Yield a mock session that behaves like the real session_scope contextmanager."""
    yield Mock()


def _package(type_name=REVISED_APPLICATION, status=None):
    """Build a mock Type C package with one item."""
    package = Mock()
    package.id = 1
    package.type.name = type_name
    package.type.approval_type = PackageApprovalType.C
    item = Mock()
    item.submissions = []
    package.items = [item]
    package.status = status if status is not None else [PackageStatus.ACKNOWLEDGED.value]
    package.update_requests = []
    package.submitted_by = None
    package.account_project_work = None
    package.decision_date = None
    return package


class TestAcceptPackage:
    """Tests for PackageService.accept_package."""

    @patch("submit_api.services.package_service.ActivityLogService")
    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_accept_sets_accepted_status_and_decision_date(self, mock_get, _open, _auth, _activity):
        """Accepting sets the package to Accepted, locks the items and stores the decision date."""
        package = _package()
        mock_get.return_value = package

        result = PackageService.accept_package(1, decision_date=PAST_DATE)

        assert result.status == [PackageStatus.ACCEPTED.value]
        assert result.decision_date == PAST_DATE
        assert package.items[0].status == ItemStatus.ACCEPTED

    @patch("submit_api.services.package_service.ActivityLogService")
    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_accept_logs_public_history_entry_with_decision_date(self, mock_get, _open, _auth, mock_activity):
        """Accepting adds an Accepted history entry, visible to both sides, with the decision date."""
        mock_get.return_value = _package()

        PackageService.accept_package(1, decision_date=PAST_DATE)

        kwargs = mock_activity.log_activity.call_args.kwargs
        assert kwargs["action"] == ActivityActionType.ACCEPTED.value
        assert kwargs["decision_date"] == PAST_DATE
        assert kwargs["visibility"] == VisibilityTypeEnum.PUBLIC.value

    @patch("submit_api.services.package_service.SubmitEmailQueueService")
    @patch("submit_api.services.package_service.ActivityLogService")
    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_accept_queues_no_email(self, mock_get, _open, _auth, _activity, mock_email):
        """Accepting does not queue an email."""
        mock_get.return_value = _package()

        PackageService.accept_package(1, decision_date=PAST_DATE)

        mock_email.queue_package_email.assert_not_called()
        mock_email.queue_package_submission_emails.assert_not_called()

    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_accept_other_package_type_raises(self, mock_get, _auth):
        """Only an EA Revised Application can be accepted."""
        mock_get.return_value = _package(type_name="Initial Project Description")

        with pytest.raises(BadRequestError):
            PackageService.accept_package(1, decision_date=PAST_DATE)

    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch.object(PackageService, "_has_open_update_requests", return_value=True)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_accept_with_open_update_requests_raises(self, mock_get, _open, _auth):
        """Accepting while update requests are open raises a BadRequestError."""
        mock_get.return_value = _package()

        with pytest.raises(BadRequestError):
            PackageService.accept_package(1, decision_date=PAST_DATE)

    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_accept_without_decision_date_raises(self, mock_get, _open, _auth):
        """The decision date is required."""
        mock_get.return_value = _package()

        with pytest.raises(BadRequestError, match="Decision Date is required"):
            PackageService.accept_package(1, decision_date=None)

    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_accept_with_future_decision_date_raises(self, mock_get, _open, _auth):
        """A decision date in the future is rejected."""
        mock_get.return_value = _package()

        with pytest.raises(BadRequestError, match="cannot be in the future"):
            PackageService.accept_package(1, decision_date=datetime.now(UTC) + timedelta(days=3))

    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_accept_already_decided_package_raises(self, mock_get, _open, _auth):
        """A package that already has a decision cannot be accepted again."""
        mock_get.return_value = _package(status=[PackageStatus.NOT_ACCEPTED.value])

        with pytest.raises(BadRequestError):
            PackageService.accept_package(1, decision_date=PAST_DATE)

    @patch("submit_api.services.package_service.authorization.require_team_lead_access")
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id", return_value=None)
    def test_accept_missing_package_raises(self, _get, _auth):
        """A missing package raises a BadRequestError."""
        with pytest.raises(BadRequestError):
            PackageService.accept_package(1, decision_date=PAST_DATE)

    @patch("submit_api.services.package_service.authorization.require_team_lead_access",
           side_effect=PermissionError)
    def test_accept_requires_team_lead_access(self, _auth):
        """Authorization is checked before anything is read."""
        with pytest.raises(PermissionError):
            PackageService.accept_package(1, decision_date=PAST_DATE)

    @patch.object(PackageService, "accept_package")
    def test_state_update_routes_accepted_to_accept_package(self, mock_accept):
        """The state endpoint sends ACCEPTED to accept_package with the decision date."""
        PackageService.update_package_state(1, {"status": "ACCEPTED", "decision_date": PAST_DATE})

        mock_accept.assert_called_once_with(1, decision_date=PAST_DATE)


class TestNotAcceptPackage:
    """Tests for PackageService.refuse_package on an EA Revised Application."""

    @staticmethod
    def _new_package():
        """Build the package created after the decision."""
        new_package = _package()
        new_package.status = [PackageStatus.NEW.value]
        return new_package

    @patch("submit_api.services.package_service.ActivityLogService")
    @patch.object(PackageService, "create_new_package_from_original")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_not_accepted_sets_status_and_creates_new_package(self, mock_get, _open, mock_create, _activity):
        """Not accepting marks the package Not Accepted and returns a New package."""
        package = _package()
        mock_get.return_value = package
        mock_create.return_value = self._new_package()

        result = PackageService.refuse_package(1, PAST_DATE, "Missing detail")

        assert package.status == [PackageStatus.NOT_ACCEPTED.value]
        assert package.decision_date == PAST_DATE
        assert result.status == [PackageStatus.NEW.value]

    @patch("submit_api.services.package_service.ActivityLogService")
    @patch.object(PackageService, "create_new_package_from_original")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_not_accepted_logs_public_entry_with_reason_and_date(self, mock_get, _open, mock_create, mock_activity):
        """The Not Accepted entry carries the reason and decision date and is visible to both sides."""
        mock_get.return_value = _package()
        mock_create.return_value = self._new_package()

        PackageService.refuse_package(1, PAST_DATE, "Missing detail")

        kwargs = mock_activity.log_activity.call_args.kwargs
        assert kwargs["action"] == ActivityActionType.NOT_ACCEPTED.value
        assert kwargs["note"] == "Missing detail"
        assert kwargs["decision_date"] == PAST_DATE
        assert kwargs["visibility"] == VisibilityTypeEnum.PUBLIC.value

    @patch("submit_api.services.package_service.SubmitEmailQueueService")
    @patch("submit_api.services.package_service.ActivityLogService")
    @patch.object(PackageService, "create_new_package_from_original")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_not_accepted_queues_no_email(self, mock_get, _open, mock_create, _activity, mock_email):
        """Not accepting does not queue an email."""
        mock_get.return_value = _package()
        mock_create.return_value = self._new_package()

        PackageService.refuse_package(1, PAST_DATE)

        mock_email.queue_package_email.assert_not_called()
        mock_email.queue_package_submission_emails.assert_not_called()

    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_not_accepted_without_decision_date_raises(self, mock_get, _open):
        """The decision date is required."""
        mock_get.return_value = _package()

        with pytest.raises(BadRequestError, match="Decision Date is required"):
            PackageService.refuse_package(1, None)

    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_not_accepted_with_future_decision_date_raises(self, mock_get, _open):
        """A decision date in the future is rejected."""
        mock_get.return_value = _package()

        with pytest.raises(BadRequestError, match="cannot be in the future"):
            PackageService.refuse_package(1, datetime.now(UTC) + timedelta(days=3))

    @patch.object(PackageService, "_has_open_update_requests", return_value=True)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_not_accepted_with_open_update_requests_raises(self, mock_get, _open):
        """Open update requests block the decision, as for the IPD."""
        mock_get.return_value = _package()

        with pytest.raises(BadRequestError):
            PackageService.refuse_package(1, PAST_DATE)

    @patch("submit_api.services.package_service.ActivityLogService")
    @patch.object(PackageService, "create_new_package_from_original")
    @patch.object(PackageService, "_has_open_update_requests", return_value=False)
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch.object(PackageService, "get_package_by_id")
    def test_ipd_not_approved_is_unchanged(self, mock_get, _open, mock_create, mock_activity):
        """The IPD still becomes Not Approved with a staff-only history entry."""
        package = _package(type_name="Initial Project Description")
        mock_get.return_value = package
        mock_create.return_value = self._new_package()

        PackageService.refuse_package(1, PAST_DATE, "Reason")

        kwargs = mock_activity.log_activity.call_args.kwargs
        assert package.status == [PackageStatus.NOT_APPROVED.value]
        assert kwargs["action"] == ActivityActionType.NOT_APPROVED.value
        assert kwargs["visibility"] == VisibilityTypeEnum.STAFF.value


class TestNotAcceptedStatusRules:
    """Status mapping and guards for the Not Accepted package."""

    @pytest.mark.parametrize("user_type", [UserType.PROPONENT, UserType.STAFF])
    def test_not_accepted_status_is_shown_to_both_sides(self, user_type):
        """Staff and proponents both see Not Accepted."""
        package = Mock()
        package.status = [PackageStatus.NOT_ACCEPTED.value]
        package.update_requests = []
        package.items = []
        package.version.version = 1

        result = PackageService.calculate_package_statuses(package, user_type)

        assert PackageStatus.NOT_ACCEPTED.value in result

    def test_update_request_is_blocked_on_not_accepted_package(self):
        """No update request can be created on a Not Accepted package."""
        package = _package(status=[PackageStatus.NOT_ACCEPTED])
        package.submitted_on = datetime(2026, 1, 1)

        with patch.object(PackageService, "get_package_by_id", return_value=package):
            with pytest.raises(BadRequestError):
                PackageService._get_and_validate_package_for_update_request(1)  # pylint: disable=protected-access

    def test_not_accepted_package_cannot_be_withdrawn(self):
        """A Not Accepted package has no withdraw option."""
        package = _package(status=[PackageStatus.NOT_ACCEPTED])
        package.type.versioning_enabled = True
        package.submitted_on = datetime(2026, 1, 1)

        assert PackageService.get_withdraw_blocker(package) == "Cannot withdraw a package that has not been accepted"
