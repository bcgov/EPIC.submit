"""Status guards must match packages loaded from the database.

`Package.status` is an ARRAY of `Enum(PackageStatus)`, so a loaded package holds
`PackageStatus` members, not their string values. These tests build packages the
way the database returns them, so a guard written as `PackageStatus.X.value in
package.status` (always False) fails here.
"""
from unittest.mock import MagicMock, Mock, patch

import pytest

import submit_api.services.package_service as package_service_module
from submit_api.exceptions import BadRequestError
from submit_api.models.package import PackageStatus
from submit_api.models.update_request import UpdateRequestStatus
from submit_api.services.package_service import PackageService
from submit_api.services.submission import SubmissionService


@pytest.fixture(autouse=True)
def mock_current_app():
    """Patch current_app to avoid application context errors."""
    with patch.object(package_service_module, "current_app", MagicMock()):
        yield


def _package(status, **attrs):
    """Build a mock package whose status holds enum members, as loaded from the database."""
    package = Mock()
    package.id = 1
    package.status = status
    package.is_provided_plan = False
    package.completed_on = None
    package.update_requests = []
    package.ensure_not_archived = Mock()
    for name, value in attrs.items():
        setattr(package, name, value)
    return package


class TestStartingReviewGuard:
    """PackageService._get_and_validate_package_for_starting_review."""

    def test_rejected_package_blocks_review(self):
        """A review cannot be started on a rejected package."""
        package = _package([PackageStatus.REJECTED])
        with patch.object(PackageService, "get_package_by_id", return_value=package):
            with pytest.raises(BadRequestError, match="rejected"):
                PackageService._get_and_validate_package_for_starting_review(1)

    def test_submitted_package_allows_review(self):
        """A submitted package can go under review."""
        package = _package([PackageStatus.SUBMITTED])
        with patch.object(PackageService, "get_package_by_id", return_value=package):
            assert PackageService._get_and_validate_package_for_starting_review(1) is package


class TestSubmitInProgressWorkPackage:
    """PackageService._submit_package moves an IN_PROGRESS work package to SUBMITTED."""

    @staticmethod
    def _submit(package):
        """Run _submit_package with its downstream side effects stubbed out."""
        session = Mock()
        with patch.multiple(
            PackageService,
            _update_items_status=Mock(),
            _update_submission_status=Mock(),
            _update_package_submission_details=Mock(),
            _close_carried_review_requests=Mock(),
            _create_email_queue_record=Mock(),
            _log_activity_submission=Mock(),
        ), patch.object(package_service_module.PackageSubmissionQueries,
                        "update_package_status_from_submissions") as recompute:
            # Capture the status at the point the recompute runs, before it is overwritten.
            seen = {}
            recompute.side_effect = lambda *_args, **_kw: seen.setdefault("status", list(package.status))
            PackageService._submit_package(package, session)
        return seen["status"], session

    def test_in_progress_work_package_set_to_submitted(self):
        """IN_PROGRESS is replaced with SUBMITTED before statuses are recomputed."""
        package = _package([PackageStatus.IN_PROGRESS], account_project_work_id=7)
        package.type.name = "Work Package"
        status, session = self._submit(package)
        assert status == [PackageStatus.SUBMITTED.value]
        session.add.assert_any_call(package)

    def test_other_status_left_alone(self):
        """A work package that is not IN_PROGRESS keeps its status."""
        package = _package([PackageStatus.NEW], account_project_work_id=7)
        package.type.name = "Work Package"
        status, _session = self._submit(package)
        assert status == [PackageStatus.NEW]


class TestAddDocumentToAcknowledgedPackage:
    """SubmissionService._validate_package_not_acknowledged."""

    @staticmethod
    def _item(package):
        """Build a mock non-contact item attached to the package."""
        item = Mock()
        item.type = Mock()
        item.type.name = "Management Plan"
        item.package = package
        return item

    @patch("submit_api.services.submission.ItemModel")
    def test_acknowledged_without_open_request_blocks(self, mock_item_model):
        """Documents cannot be added to an acknowledged package without an open update request."""
        package = _package([PackageStatus.ACKNOWLEDGED])
        mock_item_model.find_by_id.return_value = self._item(package)
        with patch.object(SubmissionService, "_is_always_editable_item", return_value=False):
            with pytest.raises(BadRequestError, match="acknowledged"):
                SubmissionService._validate_package_not_acknowledged(1)

    @patch("submit_api.services.submission.ItemModel")
    def test_acknowledged_with_open_request_allows(self, mock_item_model):
        """An open update request lets documents be added to an acknowledged package."""
        request = Mock(status=UpdateRequestStatus.OPEN.value)
        package = _package(
            [PackageStatus.ACKNOWLEDGED], update_requests=[request], type=Mock(locks_on_acknowledgement=False))
        mock_item_model.find_by_id.return_value = self._item(package)
        with patch.object(SubmissionService, "_is_always_editable_item", return_value=False):
            SubmissionService._validate_package_not_acknowledged(1)

    @pytest.mark.parametrize("update_requests", [
        [],
        [Mock(status=UpdateRequestStatus.OPEN.value)],
    ], ids=["no_request", "open_request"])
    @patch("submit_api.services.submission.ItemModel")
    def test_locked_package_blocks_changes_even_with_open_request(self, mock_item_model, update_requests):
        """Types A and B are locked once acknowledged, so an open update request does not reopen them."""
        package = _package(
            [PackageStatus.ACKNOWLEDGED], update_requests=update_requests,
            type=Mock(locks_on_acknowledgement=True))
        mock_item_model.find_by_id.return_value = self._item(package)
        with patch.object(SubmissionService, "_is_always_editable_item", return_value=False):
            with pytest.raises(BadRequestError, match="locked"):
                SubmissionService._validate_package_not_acknowledged(1)

    @patch("submit_api.services.submission.ItemModel")
    def test_locked_package_allows_changes_before_acknowledgement(self, mock_item_model):
        """A type A or B package can still be changed until it is acknowledged."""
        package = _package([PackageStatus.SUBMITTED], type=Mock(locks_on_acknowledgement=True))
        mock_item_model.find_by_id.return_value = self._item(package)
        with patch.object(SubmissionService, "_is_always_editable_item", return_value=False):
            SubmissionService._validate_package_not_acknowledged(1)
