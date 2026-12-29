"""Unit tests for verifying changed documents while accepting an update request (SUBMIT-881).

On work-related (EA) packages, staff can verify every unverified new or replaced document in
the package as part of accepting an update request. Without that choice the documents stay
unverified and keep their New Document / New Version badge.
"""
from contextlib import contextmanager
from unittest.mock import Mock, patch

import pytest

from submit_api.models.package import PackageStatus
from submit_api.models.submission import SubmissionStatus, SubmissionType
from submit_api.models.update_request import UpdateRequestStatus
from submit_api.services.package_service import PackageService
from submit_api.utils.constants import GIS_ITEM_TYPE_NAME

MODULE = 'submit_api.services.package_service'


@pytest.fixture(autouse=True)
def _mock_current_app():
    """Patch current_app so service logger calls work without an app context."""
    with patch(f'{MODULE}.current_app', new=Mock()):
        yield


@contextmanager
def _fake_session_scope():
    """Yield a mock session that behaves like the real session_scope contextmanager."""
    yield Mock()


def _document(status=SubmissionStatus.SUBMITTED, is_updated=True, active=True, deleted=False,
              virus_scan_result=None, submission_type=SubmissionType.DOCUMENT):
    """Build a mock document submission."""
    submission = Mock()
    submission.type = submission_type
    submission.status = status
    submission.is_updated = is_updated
    submission.active = active
    submission.deleted = deleted
    submission.submitted_document.virus_scan_result = virus_scan_result
    return submission


def _item(submissions, type_name='Project Description', type_id=1):
    """Build a mock package item (section)."""
    item = Mock()
    item.type.name = type_name
    item.type_id = type_id
    item.submissions = submissions
    return item


def _package(items, work_id=10, status=None):
    """Build a mock package."""
    package = Mock()
    package.id = 1
    package.account_project_work_id = work_id
    package.items = items
    package.update_requests = []
    package.status = status or [PackageStatus.SUBMITTED]
    return package


def _pending_request(item_types=(1,)):
    """Build a mock update request the proponent has answered."""
    request = Mock()
    request.submission_package_id = 1
    request.status = UpdateRequestStatus.PENDING_REVIEW.value
    request.submission_item_types = list(item_types)
    return request


@pytest.fixture(name="accept")
def accept_fixture():
    """Run accept_update_request against the given package, with the GIS role as given."""
    patches = {}

    def _accept(package, verify_documents, has_gis_role=True, request=None):
        request = request or _pending_request()
        with patch(f'{MODULE}.session_scope', _fake_session_scope), \
                patch.object(PackageService, 'get_package_by_id', return_value=package), \
                patch(f'{MODULE}.UpdateRequestModel') as update_request_model, \
                patch.object(PackageService, '_validate_gis_role_for_existing_update_request'), \
                patch(f'{MODULE}.authorization.has_gis_access', return_value=has_gis_role), \
                patch(f'{MODULE}.PackageSubmissionQueries') as queries:
            update_request_model.find_by_id.return_value = request
            patches['queries'] = queries
            PackageService.accept_update_request(package.id, 5, verify_documents=verify_documents)
        return request

    _accept.patches = patches
    return _accept


class TestAcceptWithVerification:
    """Checking "Mark these documents as verified" verifies every changed document."""

    def test_verifies_changed_documents_in_every_section(self, accept):
        """Documents outside the request's sections are verified too."""
        in_request = _document()
        elsewhere = _document()
        package = _package([_item([in_request], type_id=1), _item([elsewhere], type_id=2)])

        request = accept(package, verify_documents=True)

        assert request.status == UpdateRequestStatus.ACCEPTED.value
        for submission in (in_request, elsewhere):
            assert submission.status == SubmissionStatus.VERIFIED
            assert submission.is_updated is False

    def test_leaves_documents_that_cannot_be_verified(self, accept):
        """Already verified, unflagged, replaced, deleted, virus-rejected and form submissions are not verified."""
        already_verified = _document(status=SubmissionStatus.VERIFIED, is_updated=False)
        unflagged = _document(is_updated=False)
        replaced = _document(active=False)
        deleted = _document(deleted=True)
        rejected = _document(virus_scan_result='REJECTED')
        form = _document(submission_type=SubmissionType.FORM)
        package = _package([_item([already_verified, unflagged, replaced, deleted, rejected, form])])

        accept(package, verify_documents=True)

        assert already_verified.status == SubmissionStatus.VERIFIED
        for submission in (unflagged, replaced, deleted, rejected, form):
            assert submission.status == SubmissionStatus.SUBMITTED
        for submission in (replaced, deleted, rejected):
            assert submission.is_updated is True

    def test_recalculates_package_status(self, accept):
        """The package status is recalculated once the documents are verified."""
        package = _package([_item([_document()])])

        accept(package, verify_documents=True)

        accept.patches['queries'].update_package_status_from_submissions.assert_called_once()

    def test_keeps_acknowledged_package_status(self, accept):
        """An acknowledged package keeps its status, as when verifying one document.

        A package loaded from the database holds PackageStatus members, not strings.
        """
        package = _package([_item([_document()])],
                           status=[PackageStatus.ACKNOWLEDGED, PackageStatus.READY_FOR_APPROVAL])

        accept(package, verify_documents=True)

        accept.patches['queries'].update_package_status_from_submissions.assert_not_called()

    def test_verifies_geospatial_documents_for_gis_staff(self, accept):
        """A staff member with the GIS role verifies geospatial files too."""
        geospatial = _document()
        package = _package([_item([geospatial], type_name=GIS_ITEM_TYPE_NAME)])

        accept(package, verify_documents=True, has_gis_role=True)

        assert geospatial.status == SubmissionStatus.VERIFIED
        assert geospatial.is_updated is False

    def test_leaves_geospatial_documents_for_staff_without_gis_role(self, accept):
        """Geospatial files must be verified by the GIS team."""
        geospatial = _document()
        other = _document()
        package = _package([_item([geospatial], type_name=GIS_ITEM_TYPE_NAME), _item([other], type_id=2)])

        accept(package, verify_documents=True, has_gis_role=False)

        assert geospatial.status == SubmissionStatus.SUBMITTED
        assert geospatial.is_updated is True
        assert other.status == SubmissionStatus.VERIFIED


class TestAcceptWithoutVerification:
    """Unchecking the box accepts the request and leaves every document as it was."""

    def test_documents_stay_unverified_with_their_badge(self, accept):
        """Even documents in the request's own sections keep New Document / New Version."""
        in_request = _document()
        package = _package([_item([in_request], type_id=1)])

        request = accept(package, verify_documents=False, request=_pending_request(item_types=[1]))

        assert request.status == UpdateRequestStatus.ACCEPTED.value
        assert in_request.status == SubmissionStatus.SUBMITTED
        assert in_request.is_updated is True

    def test_does_not_recalculate_package_status(self, accept):
        """Nothing was verified, so the document-driven status is unchanged."""
        package = _package([_item([_document()])])

        accept(package, verify_documents=False)

        accept.patches['queries'].update_package_status_from_submissions.assert_not_called()


class TestNonWorkPackages:
    """Management Plans and IEM have no document verification."""

    def test_verify_documents_is_ignored(self, accept):
        """Documents are not verified on packages outside the EA workflow."""
        submission = _document()
        package = _package([_item([submission])], work_id=None)

        with patch.object(PackageService, '_reset_is_updated_for_accepted_request'):
            accept(package, verify_documents=True)

        assert submission.status == SubmissionStatus.SUBMITTED
