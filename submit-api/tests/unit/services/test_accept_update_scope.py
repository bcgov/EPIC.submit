"""Unit tests for which sections "Accept Update" and acknowledgement clear is_updated in."""
from unittest.mock import MagicMock, Mock, patch

import pytest

from submit_api.models.update_request import UpdateRequestStatus, UpdateRequestType
from submit_api.services import package_service as package_service_module
from submit_api.services.package_service import PackageService


def _accepted_request(item_types):
    """Create a mock accepted update request."""
    request = Mock()
    request.submission_item_types = item_types
    return request


class TestResetIsUpdatedForAcceptedRequest:
    """Accept Update clears only the request's sections on work-related packages."""

    def test_work_package_clears_only_the_requested_sections(self):
        """Sections without a request keep their New Document / New Version flags."""
        package = Mock(account_project_work_id=10)
        session = MagicMock()

        with patch.object(PackageService, "_reset_is_updated_for_item_types") as reset:
            PackageService._reset_is_updated_for_accepted_request(package, _accepted_request([3, 4]), session)

        reset.assert_called_once_with(package, {3, 4}, session)
        session.query.assert_not_called()

    def test_work_package_with_no_item_types_clears_nothing(self):
        """A request with no sections resets nothing."""
        package = Mock(account_project_work_id=10)
        session = MagicMock()

        with patch.object(PackageService, "_reset_is_updated_for_item_types") as reset:
            PackageService._reset_is_updated_for_accepted_request(package, _accepted_request(None), session)

        reset.assert_called_once_with(package, set(), session)

    def test_non_work_package_also_clears_sections_without_open_request(self):
        """Management Plans and IEM keep clearing every section with no open request."""
        package = Mock(account_project_work_id=None)
        session = MagicMock()
        session.query.return_value.join.return_value.filter.return_value.distinct.return_value.all.return_value = [
            (7,), (8,)]

        with patch.multiple(package_service_module, func=MagicMock(), ItemModel=MagicMock(),
                            UpdateRequestModel=MagicMock(), Submission=MagicMock()), \
                patch.object(PackageService, "_reset_is_updated_for_item_types") as reset:
            PackageService._reset_is_updated_for_accepted_request(package, _accepted_request([3]), session)

        reset.assert_called_once_with(package, {3, 7, 8}, session)

    def test_reset_for_item_types_skips_query_when_empty(self):
        """No sections means no update statement runs."""
        session = MagicMock()

        PackageService._reset_is_updated_for_item_types(Mock(id=1), set(), session)

        session.query.assert_not_called()

    def test_reset_for_item_types_updates_flagged_submissions(self):
        """Flagged submissions in the given sections are reset."""
        session = MagicMock()

        PackageService._reset_is_updated_for_item_types(Mock(id=1), {3}, session)

        session.query.return_value.filter.return_value.update.assert_called_once()


@pytest.fixture(name="session")
def session_fixture():
    """Return a mock database session."""
    return MagicMock()


def _update_request(status=UpdateRequestStatus.PENDING_REVIEW.value, active=True,
                    request_type=UpdateRequestType.UPDATE):
    """Create a mock update request."""
    request = Mock()
    request.status = status
    request.active = active
    request.type = request_type
    return request


class TestClearUpdatedOnAcknowledge:
    """Acknowledging a work-related package clears Updated."""

    def test_clears_document_flags_and_accepts_answered_requests(self, session):
        """is_updated is reset on every submission and pending-review requests are accepted."""
        submission = Mock(is_updated=True)
        item = Mock(submissions=[submission])
        request = _update_request()
        package = Mock(account_project_work_id=10, items=[item], update_requests=[request])

        PackageService._clear_updated_on_acknowledge(package, session)

        assert submission.is_updated is False
        assert request.status == UpdateRequestStatus.ACCEPTED.value
        assert request.active is False

    def test_leaves_open_requests_alone(self, session):
        """An open request (not yet answered) is not accepted by acknowledging."""
        request = _update_request(status=UpdateRequestStatus.OPEN.value)
        package = Mock(account_project_work_id=10, items=[], update_requests=[request])

        PackageService._clear_updated_on_acknowledge(package, session)

        assert request.status == UpdateRequestStatus.OPEN.value
        assert request.active is True

    def test_non_work_package_is_untouched(self, session):
        """Management Plans and IEM are not affected."""
        submission = Mock(is_updated=True)
        package = Mock(account_project_work_id=None, items=[Mock(submissions=[submission])], update_requests=[])

        PackageService._clear_updated_on_acknowledge(package, session)

        assert submission.is_updated is True
