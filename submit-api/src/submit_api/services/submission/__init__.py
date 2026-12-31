"""Service for submission management."""
from datetime import datetime

from flask import current_app

from submit_api.auth import jwt
from submit_api.models.account_project import AccountProject
from submit_api.utils.roles import EpicSubmitRole
from submit_api.enums.item_status import ItemStatus
from submit_api.exceptions import BadRequestError, PermissionDeniedError, UnprocessableEntityError
from submit_api.models.user import UserType
from submit_api.models import Item as ItemModel, Package as PackageModel, User as UserModel
from submit_api.models.item_type import SubmissionItemType
from submit_api.models.package import PackageStatus
from submit_api.models.update_request import UpdateRequestStatus
from submit_api.models.db import db, session_scope
from submit_api.models.geo_data_upload import GeoDataUpload
from submit_api.models.item_type import SubmissionMethod
from submit_api.models.package_item_type import PackageItemType
from submit_api.enums.package_type import PackageApprovalType, PackageTypeEnum, REPORT_RELATED_TYPES
from submit_api.models.queries.package import PackageSubmissionQueries
from submit_api.models.submission import (
    MAIN_DOCUMENT_SORT_ORDER,
    SUPPORTING_DOCUMENT_SORT_ORDER,
    Submission as SubmissionModel,
    SubmissionType,
    SubmissionStatus,
    ALLOWED_TRANSITIONS,
    is_virus_rejected,
)
from submit_api.services import authorization
from submit_api.services.document_service_client import DocumentServiceClient
from submit_api.services.geo import GeoService
from submit_api.services.item_service import ItemService
from submit_api.services.submission.submission_creator_factory import (
    DocumentSubmissionCreator, FormSubmissionCreator, SubmissionCreatorFactory)
from submit_api.utils.submission_validation import MISSING_SECTION_FILE_MESSAGE
from submit_api.utils.constants import BC_TIMEZONE
from submit_api.utils.token_info import TokenInfo

# Item statuses a client may send when creating or editing a submission.
CLIENT_SETTABLE_ITEM_STATUSES = frozenset({
    ItemStatus.NEW.value,
    ItemStatus.PARTIALLY_COMPLETED.value,
    ItemStatus.COMPLETED.value,
})


class SubmissionService:
    """Submission management service."""

    @classmethod
    def make_submission_creator(cls, submission_type) -> SubmissionCreatorFactory:
        """Make a new submission creator."""
        submission_creators = {
            SubmissionType.FORM.value: FormSubmissionCreator(),
            SubmissionType.DOCUMENT.value: DocumentSubmissionCreator()
        }
        submission_creator = submission_creators.get(submission_type)
        if not submission_creator:
            raise ValueError(f"Submission type {submission_type} is not supported.")
        return submission_creator

    @classmethod
    def get_submission_by_id(cls, submission_id):
        """Get submission by id."""
        submission = SubmissionModel.find_by_id(submission_id)
        if not submission:
            raise ValueError("Submission not found.")
        return submission

    @staticmethod
    def _should_flag_is_updated(item):
        """Return True when a change to this item should flag its submission as updated.

        A submission is "updated" (and therefore eligible for the New Version /
        New Document badges) only when the change happens after the package it
        belongs to has already been submitted (``submitted_on`` set) - e.g.
        documents added/replaced in response to an update request.

        The package version number is deliberately not considered. A later
        version (withdrawal, rejection, staff- or holder-created new version)
        is a new, empty package: everything uploaded to it before its own first
        submission is a first upload, not an update.
        """
        if not item or not item.package:
            return False
        return bool(item.package.submitted_on)

    @staticmethod
    def _local_today():
        """Return today's date in BC Pacific Time."""
        return datetime.now(BC_TIMEZONE).date()

    @classmethod
    def _require_eao_report_upload_access(cls):
        """Allow only MPT Staff / MPT Manager (or full_access) staff users; otherwise 403."""
        # pylint: disable=import-outside-toplevel
        from submit_api.services.package_access_control import PackageAccessControl

        user = UserModel.get_by_guid(TokenInfo.get_username())
        if not user or user.type != UserType.STAFF \
                or not PackageAccessControl.has_report_eao_upload_role():
            raise PermissionDeniedError("You do not have permission to add documents on behalf of the holder.")

    @classmethod
    def _validate_eao_upload(cls, item_id, request_data):
        """Validate an EAO upload of a report/notification document.

        Raises PermissionDeniedError (403) without an MPT role, and UnprocessableEntityError
        (422) for a non-report package, a non-document submission, or a missing/future date.
        """
        cls._require_eao_report_upload_access()
        item = ItemModel.find_by_id(item_id)
        package_type = item.package.type.name if item and item.package and item.package.type else None
        if package_type not in REPORT_RELATED_TYPES:
            raise UnprocessableEntityError("Documents can only be added on behalf of the holder to reports.")
        if request_data.get("type") != SubmissionType.DOCUMENT.value:
            raise UnprocessableEntityError("Only documents can be added on behalf of the holder.")
        received_date = request_data.get("received_date")
        if not received_date:
            raise UnprocessableEntityError("Please enter the date the EAO received the document.")
        if received_date > cls._local_today():
            raise UnprocessableEntityError("The date received cannot be in the future.")

    @classmethod
    def _build_document_submission_data(cls, request_data, is_eao_upload):
        """Build the document creation data, never trusting client-supplied EAO flags."""
        submission_data = {
            key: value for key, value in (request_data.get("data") or {}).items()
            if key not in ("is_eao_uploaded", "received_date", "status")
        }
        # Carry the priority into creation so every document starts with its final order.
        submission_data["sort_order"] = request_data.get("sort_order", SUPPORTING_DOCUMENT_SORT_ORDER)
        if is_eao_upload:
            submission_data["is_eao_uploaded"] = True
            submission_data["received_date"] = request_data.get("received_date")
        return submission_data

    @classmethod
    def create_submission(cls, item_id, request_data):
        """Create a new submission."""
        item = cls._check_assigned_on_package(item_id)
        if item.package.is_other_reports is True:
            raise BadRequestError("Other Reports documents must be filed together as a submission.")
        is_eao_upload = bool(request_data.get("is_eao_upload"))
        if is_eao_upload:
            cls._validate_eao_upload(item_id, request_data)
        else:
            if request_data.get("received_date"):
                raise UnprocessableEntityError("A received date is only allowed for documents added by the EAO.")
            cls._validate_package_not_acknowledged(item_id)
            cls._validate_client_item_status(request_data.get("status"))
        is_geospatial = False
        with session_scope() as session:
            submission_type = request_data.get("type")
            submission_creator = cls.make_submission_creator(submission_type)

            submission_data = request_data.get("data")
            if submission_type == SubmissionType.DOCUMENT.value:
                submission_data = cls._build_document_submission_data(request_data, is_eao_upload)
            submission = submission_creator.create(item_id, submission_data, session)

            if not is_eao_upload:
                cls.update_submission_item_status(item_id, request_data.get("status"), session)

            # Flag the submission as updated when the change happens within an
            # already-submitted package (see _should_flag_is_updated).
            # EAO uploads are final, so they are never flagged as updated.
            item = ItemModel.find_by_id(item_id)
            if not is_eao_upload and cls._should_flag_is_updated(item):
                submission.is_updated = True
                session.add(submission)

            # Check if the document being created is geospatial
            is_geospatial = (submission.type == SubmissionType.DOCUMENT and
                             submission.submitted_document and
                             submission.submitted_document.folder == 'geospatial')

        if is_geospatial:
            cls.trigger_geo_process(item_id)

        return submission

    @staticmethod
    def _require_editable_document(package):
        """Keep a filing intact until staff move the whole filing to a listed package."""
        if package.is_other_reports is True:
            raise BadRequestError("Documents in Other Reports & Recurring Submissions can't be deleted or replaced.")

    @classmethod
    def replace_submission(cls, submission_id, request_data):
        """Create a new submission."""
        submission = cls.get_submission_by_id(submission_id)
        cls._check_assigned_on_package(submission.item_id)
        cls._validate_package_not_acknowledged(submission.item_id)
        package = cls._validate_package_is_open(submission.id)
        cls._require_editable_document(package)
        submission_type = request_data.get("type")
        submission_creator = cls.make_submission_creator(submission_type)
        submission_data = request_data.get("data")

        # Check if the document being replaced is geospatial
        is_geospatial = (submission.type == SubmissionType.DOCUMENT and
                         submission.submitted_document and
                         submission.submitted_document.folder == 'geospatial')

        url_to_cleanup = None
        if is_geospatial and submission.status == SubmissionStatus.PENDING:
            url_to_cleanup = submission.submitted_document.url

        new_submission = submission_creator.replace(submission_id, submission_data)

        # Flag the submission as updated when the change happens within an
        # already-submitted package (see _should_flag_is_updated).
        with session_scope() as session:
            item = ItemModel.find_by_id(new_submission.item_id)
            if cls._should_flag_is_updated(item):
                new_submission.is_updated = True
                session.add(new_submission)

        if is_geospatial:
            cls.trigger_geo_process(new_submission.item_id)

        if url_to_cleanup:
            cls._cleanup_document_artifacts(url_to_cleanup)

        return new_submission

    @classmethod
    def move_submission(cls, submission_id, request_data):
        """Move an existing submission document."""
        submission = cls.get_submission_by_id(submission_id)
        cls._check_assigned_on_package(submission.item_id)
        package = cls._validate_package_is_open(submission.id)
        cls._require_editable_document(package)
        submission_type = request_data.get("type")
        submission_creator = cls.make_submission_creator(submission_type)
        submission_data = request_data.get("data")
        return submission_creator.move(submission_id, submission_data)

    @classmethod
    def get_submission_by_id_and_validate_edit(cls, submission_id):
        """Get submission by id."""
        submission = cls.get_submission_by_id(submission_id)
        if not submission:
            raise ValueError("Submission not found.")
        if submission.type != SubmissionType.FORM:
            raise ValueError("Submission type is not supported.")

        if not submission.submitted_form:
            raise ValueError("Submission form not found.")

        submission_item = ItemModel.find_by_id(submission.item_id)
        if not submission_item:
            raise ValueError("Item not found.")

        # Contact information on the latest version is always editable, in any status.
        if cls._is_always_editable_item(submission_item):
            return submission

        if submission_item.status in [ItemStatus.ACCEPTED, ItemStatus.SATISFIED,
                                      ItemStatus.APPROVED, ItemStatus.PASSED_CONSULTATION_CHECK]:
            raise ValueError("Section is already completed.")
        submission_package = PackageModel.find_by_id(submission_item.package_id)
        is_business_data = submission_item.type.submission_method == SubmissionMethod.FORM_SUBMISSION
        if not is_business_data and submission_package.completed_on:
            raise ValueError("Package is already completed.")
        return submission

    @classmethod
    def edit_submission_form(cls, submission_id, request):
        """Edit a submission form."""
        cls._validate_client_item_status(request.get("status"))
        with session_scope() as session:
            submission = cls.get_submission_by_id_and_validate_edit(submission_id)
            cls._check_assigned_on_package(submission.item_id)
            submission.submitted_form.submission_json = request.get('data')
            session.add(submission.submitted_form)

            status = request.get("status")
            item_id = submission.item_id
            SubmissionService.update_submission_item_status(item_id, status, session)
            return submission

    @staticmethod
    def validate_other_report_verification(submission, status):
        """Only staff with report edit access can verify an Entity filing."""
        user = UserModel.get_by_guid(TokenInfo.get_username())
        project = AccountProject.find_by_id(submission.item.package.account_project_id)
        if not user or user.type != UserType.STAFF or not authorization.can_view_other_reports(user, project) or not (
            jwt.contains_role([EpicSubmitRole.EAO_EDIT.value, EpicSubmitRole.FULL_ACCESS.value])
        ):
            raise PermissionDeniedError("Staff report verification access is required.")
        if submission.is_eao_uploaded or status != SubmissionStatus.VERIFIED.value:
            raise BadRequestError("Only Entity documents can be verified in Other Reports.")

    @classmethod
    def update_submission_status(cls, submission_id, status):
        """Update the status of the submission."""
        with session_scope() as session:
            submission = cls.get_submission_by_id(submission_id)
            # A withdrawn package is closed: staff can no longer verify, acknowledge or undo a document.
            submission.item.package.ensure_not_withdrawn()
            if submission.item.package.is_other_reports is True:
                cls.validate_other_report_verification(submission, status)
            existing_status = submission.status
            if existing_status != status:
                # Resolve the approval type from the submission's package
                package = cls.get_package_by_submission_id(submission_id)
                approval_type = package.type.approval_type

                if approval_type is None:
                    if not package.type.versioning_enabled:
                        approval_type = PackageApprovalType.B

                if approval_type is None:
                    raise ValueError(
                        f"Package type '{package.type.name}' has no approval type configured. "
                        "Cannot validate status transition."
                    )

                # Validate state transition
                cls._validate_submission_status_transition(approval_type, existing_status, SubmissionStatus[status])

                # A document the virus scan rejected cannot be verified or acknowledged.
                # Reverting to SUBMITTED stays allowed for one verified before the scan finished.
                if is_virus_rejected(submission) and SubmissionStatus[status] in (
                    SubmissionStatus.VERIFIED, SubmissionStatus.ACKNOWLEDGED
                ):
                    raise BadRequestError("This document was rejected by the virus scan and cannot be verified.")

                submission.status = status

                # Clear the New Version / New Document badge once a staff member
                # verifies or acknowledges the document. The badge is driven by
                # is_updated, so resetting it here hides the badge after review.
                if SubmissionStatus[status] in (SubmissionStatus.VERIFIED, SubmissionStatus.ACKNOWLEDGED):
                    submission.is_updated = False

                session.add(submission)
                session.flush()
                # Only update package status if it's not already ACKNOWLEDGED
                if PackageStatus.ACKNOWLEDGED not in package.status:
                    PackageSubmissionQueries.update_package_status_from_submissions(package.id, session, package)
                current_app.logger.info(f"Submission {submission_id} status updated to {status}.")
            return submission

    @classmethod
    def _validate_submission_status_transition(cls, approval_type, current_status, next_status):
        """Enforces valid status transitions based on package approval type."""
        transitions = ALLOWED_TRANSITIONS.get(approval_type)
        if transitions is None:
            raise ValueError(f"No transition rules defined for approval type: {approval_type}")

        allowed = transitions.get(current_status)
        if not allowed:
            raise ValueError(
                f"Status '{current_status.value}' has no valid transitions for "
                f"{approval_type.value} packages."
            )

        if next_status not in allowed:
            raise ValueError(
                f"Cannot transition from '{current_status.value}' to '{next_status.value}' "
                f"for {approval_type.value} packages. "
                f"Valid transitions: {sorted(s.value for s in allowed)}"
            )

    @staticmethod
    def _validate_client_item_status(status):
        """Reject item statuses a client may not set.

        Clients only move an item through the completion flow. Review and staff
        outcomes (PROVIDED, APPROVED, ...) are set by their own services.
        """
        if status and status not in CLIENT_SETTABLE_ITEM_STATUSES:
            current_app.logger.warning(f"Rejected client-supplied item status {status!r}.")
            raise BadRequestError("This status cannot be set on a submission item.")

    @classmethod
    def update_submission_item_status(cls, item_id, status, session):
        """Update the status of the submission item."""
        if not status:
            return

        # Validate required document submissions before marking as COMPLETED
        if status == ItemStatus.COMPLETED.value:
            cls._validate_required_document_submission(item_id, session)
            cls._validate_geospatial_uploads_approved(item_id)

        ItemService.update_submission_item_status(item_id, status, session)

    @classmethod
    def _validate_geospatial_uploads_approved(cls, item_id):
        """Block completion while any geospatial upload for the item is unapproved.

        Prevents bypassing the map-preview approve/reject step by navigating away
        (back/refresh) while a file is still processing. Items without geospatial
        uploads are unaffected.
        """
        if GeoService.has_unapproved_uploads(item_id):
            raise BadRequestError(
                "Cannot mark item as COMPLETED. All geospatial files must be "
                "reviewed and approved before submitting."
            )

    @classmethod
    def _validate_required_document_submission(cls, item_id, session):
        """Require a main document before completing a required document item."""
        # Get the item with its relationships
        item = ItemModel.find_by_id(item_id)
        if not item:
            raise BadRequestError("Item not found.")

        # Check if this item type is required for the package type
        package = PackageModel.find_by_id(item.package_id)
        if not package:
            raise BadRequestError("Package not found.")

        package_item_type = PackageItemType.query.filter_by(
            package_type_id=package.type_id,
            item_type_id=item.type_id
        ).first()

        # Only validate if the item is required
        if not package_item_type or not package_item_type.is_required:
            return

        # Only validate for document upload items
        if item.type.submission_method != SubmissionMethod.DOCUMENT_UPLOAD:
            return

        # Query the session so a main file created earlier in this same request counts.
        has_main_document_submission = session.query(SubmissionModel).filter_by(
            item_id=item_id,
            type=SubmissionType.DOCUMENT,
            active=True,
            deleted=False,
            sort_order=MAIN_DOCUMENT_SORT_ORDER,
        ).filter(
            SubmissionModel.submitted_document_id.isnot(None)
        ).first() is not None

        if not has_main_document_submission:
            raise BadRequestError(MISSING_SECTION_FILE_MESSAGE)

    @classmethod
    def delete_submission(cls, submission_id):
        """Delete a submission."""
        submission = SubmissionModel.find_by_id(submission_id)
        if not submission:
            raise ValueError("Submission not found.")
        cls._check_assigned_on_package(submission.item_id)
        if submission.is_eao_uploaded:
            # Used to undo a partly saved EAO upload; only the roles that can add can remove.
            cls._require_eao_report_upload_access()
        else:
            cls._validate_package_not_acknowledged(submission.item_id)
        package = cls._validate_package_is_open(submission.id)
        cls._require_editable_document(package)

        url_to_delete = None
        if submission.type == SubmissionType.DOCUMENT and submission.submitted_document:
            if submission.submitted_document.folder == 'geospatial':
                url_to_delete = submission.submitted_document.url

        # Flag the submission as updated before deleting when the change happens
        # within an already-submitted package (see _should_flag_is_updated).
        item = ItemModel.find_by_id(submission.item_id)
        if cls._should_flag_is_updated(item):
            submission.is_updated = True
            db.session.add(submission)
            db.session.commit()

        submission.delete()

        if url_to_delete:
            cls._cleanup_document_artifacts(url_to_delete)

        return submission

    @classmethod
    def _cleanup_document_artifacts(cls, url_to_delete):
        """Clean up S3 artifacts and GeoDataUpload records associated with a document URL."""
        geo_upload = GeoDataUpload.query.filter_by(raw_s3_key=url_to_delete).first()

        try:
            current_app.logger.info(f"Requesting S3 deletion for {url_to_delete}")
            presigned_url = DocumentServiceClient.get_presigned_delete_url(url_to_delete)
            DocumentServiceClient.delete_via_presigned_url(presigned_url)
        except Exception as exc:  # pylint: disable=broad-except # noqa: B902
            current_app.logger.warning("Failed to delete document from S3 %s: %s", url_to_delete, exc)

        if geo_upload:
            for s3_key in [geo_upload.preview_s3_key, geo_upload.standard_s3_key]:
                if s3_key:
                    try:
                        current_app.logger.info("Requesting S3 deletion for processed layer %s", s3_key)
                        del_url = DocumentServiceClient.get_presigned_delete_url(s3_key)
                        DocumentServiceClient.delete_via_presigned_url(del_url)
                    except Exception as exc:  # pylint: disable=broad-except # noqa: B902
                        current_app.logger.warning("Failed to delete processed layer from S3 %s: %s", s3_key, exc)

            current_app.logger.info("Deleting associated GeoDataUpload record for %s", url_to_delete)
            db.session.delete(geo_upload)
            db.session.commit()

    @classmethod
    def soft_delete_submission(cls, submission_id):
        """Delete a submission."""
        submission = SubmissionModel.find_by_id(submission_id)
        if not submission:
            raise ValueError("Submission not found.")
        cls._validate_package_not_acknowledged(submission.item_id)
        package = cls._validate_package_is_open(submission.id)
        cls._require_editable_document(package)

        # Flag the submission as updated before soft deleting when the change happens
        # within an already-submitted package (see _should_flag_is_updated).
        with session_scope() as session:
            item = ItemModel.find_by_id(submission.item_id)
            if cls._should_flag_is_updated(item):
                submission.is_updated = True
                session.add(submission)

        submission_creator = cls.make_submission_creator(submission.type.value)
        deleted_submission = submission_creator.soft_delete(submission_id)
        return deleted_submission

    @classmethod
    def get_all_versions(cls, submission_id, package_id=None):
        """Fetch all versions of a submission by its root submission ID."""
        with session_scope():
            submission: SubmissionModel = SubmissionModel.find_by_id(submission_id)
            if not submission:
                current_app.logger.error("Submission with id %s not found for get_all_versions.", submission_id)
                return None

            root_submission_id = submission.root_submission_id or submission.id
            current_app.logger.debug("Fetching all versions for root_submission_id: %s.", root_submission_id)
            return SubmissionModel.find_all_versions(root_submission_id, package_id=package_id)

    @classmethod
    def _check_assigned_on_package(cls, item_id):
        """Check if the item is assigned on the package."""
        item = ItemModel.find_by_id(item_id)
        if not item:
            raise ValueError("Item not found.")
        authorization.has_access_to_package(item.package_id)
        if item.package:
            item.package.ensure_not_archived()
        cls._authorize_staff_contact_info_edit(item)
        return item

    @staticmethod
    def _authorize_staff_contact_info_edit(item):
        """Require EDIT permission when a staff user edits contact information.

        Proponent access is already covered by ``has_access_to_package``. Staff users
        pass that check with only READ (eao_view); editing contact information must
        additionally require EDIT (eao_edit / full_access).
        """
        # pylint: disable=import-outside-toplevel
        from submit_api.enums.package_operation import PackageOperation
        from submit_api.services.package_access_control import PackageAccessControl

        if not SubmissionService._is_always_editable_item(item):
            return

        user = UserModel.get_by_guid(TokenInfo.get_username())
        if user and user.type == UserType.STAFF:
            PackageAccessControl.check_package_access(item.package_id, PackageOperation.EDIT)

    @classmethod
    def get_package_by_submission_id(cls, submission_id):
        """Get package by submission id."""
        submission = SubmissionModel.find_by_id(submission_id)
        if not submission:
            raise ValueError("Submission not found.")
        item = ItemModel.find_by_id(submission.item_id)
        if not item:
            raise ValueError("Item not found.")
        submission_package = PackageModel.find_by_id(item.package_id)
        if not submission_package:
            raise ValueError("Package not found.")
        return submission_package

    @classmethod
    def _validate_package_is_open(cls, submission_id, submission_package=None):
        """Validate if the package is open."""
        if not submission_package:
            submission_package = cls.get_package_by_submission_id(submission_id)
        submission_package.ensure_not_archived()
        if submission_package.completed_on:
            raise ValueError("Package is already completed.")
        return submission_package

    @classmethod
    def trigger_geo_process(cls, item_id):
        """Trigger geospatial processing for newly uploaded files related to an item."""
        submissions = SubmissionModel.query.filter_by(
            item_id=item_id,
            type=SubmissionType.DOCUMENT,
            deleted=False,
            active=True
        ).all()

        triggered_uploads = []
        # pylint: disable=protected-access
        app = current_app._get_current_object()

        for sub in submissions:
            if not sub.submitted_document:
                continue

            doc = sub.submitted_document
            if doc.folder != 'geospatial':
                continue

            ext = doc.name.split('.')[-1].lower() if '.' in doc.name else ''
            if ext not in ('shp', 'zip'):
                continue

            # Skip if already being tracked
            existing = GeoDataUpload.query.filter_by(raw_s3_key=doc.url).first()
            if existing:
                continue

            upload = GeoDataUpload(
                filename=doc.name,
                file_type=ext,
                file_size_kb=0.0,
                raw_s3_key=doc.url,
                status='processing',
            )
            db.session.add(upload)
            db.session.flush()
            triggered_uploads.append(upload)

        db.session.commit()

        result = []
        for upload in triggered_uploads:
            GeoService.submit_processing_job(app, upload.id)
            result.append({'id': upload.id, 'filename': upload.filename})

        return result

    @staticmethod
    def _is_always_editable_item(item):
        """Return True when the item is always editable on the latest package version.

        The Submission Contact Information item can be edited by both proponent and staff
        users in any package status, as long as the package is the latest version.
        """
        if not item or not item.type:
            return False
        if item.type.name != SubmissionItemType.CONTACT_INFORMATION.value:
            return False
        package = item.package
        return bool(package and package.is_latest_version)

    @classmethod
    def _validate_package_not_acknowledged(cls, item_id):
        """Validate that the package is not acknowledged without open update requests."""
        item = ItemModel.find_by_id(item_id)
        if not item:
            raise ValueError("Item not found.")

        package = item.package
        if not package:
            raise ValueError("Package not found.")

        # Contact information on the latest version is always editable, in any status.
        if cls._is_always_editable_item(item):
            return

        # Block if package is approved, rejected, or not approved
        if PackageStatus.APPROVED in package.status:
            raise BadRequestError("Cannot add documents to an approved package")
        if PackageStatus.REJECTED in package.status:
            raise BadRequestError("Cannot add documents to a rejected package")
        if PackageStatus.NOT_APPROVED in package.status:
            raise BadRequestError("Cannot add documents to a not approved package")
        if PackageStatus.NOT_ACCEPTED in package.status:
            raise BadRequestError("Cannot add documents to a not accepted package")
        if (package.type and package.type.name == PackageTypeEnum.REVISED_APPLICATION.value
                and PackageStatus.ACCEPTED in package.status):
            raise BadRequestError("Cannot add documents to an accepted package")

        # Check if package is acknowledged
        is_acknowledged = PackageStatus.ACKNOWLEDGED in package.status

        # Types A and B are locked once acknowledged, even if an update request is still open.
        if is_acknowledged and package.type and package.type.locks_on_acknowledgement:
            raise BadRequestError("Cannot change an acknowledged package. It has been locked by the EAO")

        # Get open update requests
        open_update_requests = [request for request in package.update_requests
                                if request.status == UpdateRequestStatus.OPEN.value]

        # Block if acknowledged without open update requests
        if is_acknowledged and not open_update_requests:
            raise BadRequestError("Cannot add items to an acknowledged package without an open update request")

    #     # Validate item type is requested in open update requests
    #     if open_update_requests:
    #         cls._validate_item_type_requested(item, open_update_requests)

    # @classmethod
    # def _validate_item_type_requested(cls, item, open_update_requests):
    #     """Validate that the item type is requested in at least one open update request."""
    #     item_type_id = item.type_id

    #     # Check if any open update request includes this item type
    #     is_requested = any(
    #         item_type_id in request.submission_item_types
    #         for request in open_update_requests
    #     )

    #     if not is_requested:
    #         raise BadRequestError(
    #             f"Cannot add items to '{item.type.name}' section. "
    #             f"This section is not included in any open update requests."
    #         )
