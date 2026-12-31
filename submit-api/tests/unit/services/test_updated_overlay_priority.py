"""Unit tests for the Updated / Update Requested overlay rules on work-related packages."""
from unittest.mock import Mock

from submit_api.models.package import NonCanonicalPackageStatus, PackageStatus
from submit_api.models.update_request import UpdateRequestStatus, UpdateRequestType
from submit_api.models.user import UserType
from submit_api.services.package_service import PackageService

UPDATED = NonCanonicalPackageStatus.UPDATED.value
UPDATE_REQUESTED = NonCanonicalPackageStatus.UPDATE_REQUESTED.value


def _submission(is_updated=True, status="SUBMITTED", active=True, deleted=False):
    """Create a mock document submission."""
    submission = Mock()
    submission.is_updated = is_updated
    submission.status.value = status
    submission.active = active
    submission.deleted = deleted
    submission.submitted_document = None
    return submission


def _item(*submissions):
    """Create a mock item holding the given submissions."""
    item = Mock()
    item.status.value = "SUBMITTED"
    item.submissions = list(submissions)
    return item


def _update_request(status=UpdateRequestStatus.OPEN.value, active=True):
    """Create a mock UPDATE-type update request."""
    request = Mock()
    request.type = UpdateRequestType.UPDATE
    request.active = active
    request.status = status
    return request


def _package(submissions, update_requests=None, work_id=10, status=PackageStatus.ACKNOWLEDGED.value):
    """Create a mock package for calculate_package_statuses."""
    package = Mock()
    package.status = [status]
    package.account_project_work_id = work_id
    package.update_requests = update_requests or []
    package.items = [_item(*submissions)]
    package.type.name = "Initial Project Description"
    package.version.version = 1
    return package


class TestWorkPackageOverlayPriority:
    """Update Requested wins over Updated while a request is open."""

    def test_unverified_change_without_request_shows_updated(self):
        """A changed, unverified document with no request shows Updated."""
        package = _package([_submission()])

        result = PackageService.calculate_package_statuses(package, UserType.STAFF)

        assert UPDATED in result
        assert UPDATE_REQUESTED not in result

    def test_open_request_hides_updated_even_with_unverified_documents(self):
        """Sending a request over unverified changes shows Update Requested, not Updated."""
        package = _package([_submission()], [_update_request()])

        result = PackageService.calculate_package_statuses(package, UserType.STAFF)

        assert UPDATE_REQUESTED in result
        assert UPDATED not in result

    def test_open_request_does_not_change_document_flags(self):
        """The document badge flag stays set while Update Requested shows."""
        submission = _submission()
        package = _package([submission], [_update_request()])

        PackageService.calculate_package_statuses(package, UserType.PROPONENT)

        assert submission.is_updated is True

    def test_answered_request_shows_updated(self):
        """After the proponent answers (pending review), Updated replaces Update Requested."""
        package = _package([_submission()], [_update_request(UpdateRequestStatus.PENDING_REVIEW.value)])

        result = PackageService.calculate_package_statuses(package, UserType.STAFF)

        assert UPDATED in result
        assert UPDATE_REQUESTED not in result

    def test_answered_request_keeps_updated_after_all_documents_verified(self):
        """Updated stays until Accept Update, even when every document is verified."""
        package = _package([_submission(is_updated=False, status="VERIFIED")],
                           [_update_request(UpdateRequestStatus.PENDING_REVIEW.value)])

        result = PackageService.calculate_package_statuses(package, UserType.STAFF)

        assert UPDATED in result

    def test_no_changes_shows_no_overlay(self):
        """Without unverified changes or requests, no overlay shows."""
        package = _package([_submission(is_updated=False, status="VERIFIED")])

        result = PackageService.calculate_package_statuses(package, UserType.STAFF)

        assert UPDATED not in result
        assert UPDATE_REQUESTED not in result

    def test_verified_change_clears_updated(self):
        """Once the changed document is verified (flag cleared), Updated is gone."""
        package = _package([_submission(is_updated=False, status="VERIFIED")])

        assert UPDATED not in PackageService.calculate_package_statuses(package, UserType.PROPONENT)

    def test_undone_verification_without_flag_does_not_bring_updated_back(self):
        """Undo Verification returns the document to SUBMITTED but leaves is_updated False."""
        package = _package([_submission(is_updated=False, status="SUBMITTED")])

        assert UPDATED not in PackageService.calculate_package_statuses(package, UserType.STAFF)

    def test_replaced_deleted_and_inactive_documents_do_not_hold_updated(self):
        """Documents that can no longer be verified never keep Updated showing."""
        package = _package([_submission(active=False), _submission(deleted=True)])

        assert UPDATED not in PackageService.calculate_package_statuses(package, UserType.STAFF)

    def test_virus_rejected_document_does_not_hold_updated(self):
        """A virus-rejected document cannot be verified, so it never holds Updated."""
        submission = _submission()
        submission.submitted_document = Mock(virus_scan_result="REJECTED")
        package = _package([submission])

        assert UPDATED not in PackageService.calculate_package_statuses(package, UserType.STAFF)


class TestNonWorkPackageOverlayUnchanged:
    """Management Plans and IEM keep the original overlay behaviour."""

    def test_updated_still_hides_update_requested(self):
        """Without a work link, Updated continues to suppress Update Requested."""
        package = _package([_submission()], [_update_request()], work_id=None)

        result = PackageService.calculate_package_statuses(package, UserType.STAFF)

        assert UPDATED in result
        assert UPDATE_REQUESTED not in result

    def test_pending_review_request_alone_does_not_show_updated(self):
        """The pending-review rule applies to work packages only."""
        package = _package([_submission(is_updated=False)],
                           [_update_request(UpdateRequestStatus.PENDING_REVIEW.value)], work_id=None)

        assert UPDATED not in PackageService.calculate_package_statuses(package, UserType.STAFF)
