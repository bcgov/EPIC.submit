"""Service for package management."""
# pylint: disable=too-many-lines
from collections import defaultdict
from datetime import date, datetime, timedelta, UTC

from flask import current_app
from sqlalchemy import func

from submit_api.enums.activity_type import ActorTypeEnum, ActivityActionType, VisibilityTypeEnum
from submit_api.enums.item_status import ItemStatus
from submit_api.enums.package_type import (
    MANAGEMENT_PLAN_RELATED_TYPES,
    REPORT_RELATED_TYPES,
    PackageApprovalType,
    PackageTypeEnum,
)
from submit_api.enums.role import ProponentPermissionsEnum
from submit_api.exceptions import (
    BadRequestError, ResourceExistsError, ResourceNotFoundError, UnprocessableEntityError)
from submit_api.models import Item as ItemModel, Submission, User
from submit_api.models import Package as PackageModel
from submit_api.models import PackageType as PackageTypeModel
from submit_api.models import PackageVersion as PackageVersionModel
from submit_api.models import UpdateRequest as UpdateRequestModel
from submit_api.models.account_project import AccountProject
from submit_api.models.account_project_work import AccountProjectWork as AccountProjectWorkModel
from submit_api.models.db import db, session_scope
from submit_api.models.package import PackageStatus, NonCanonicalPackageStatus
from submit_api.models.package_item_type import PackageItemType as PackageItemTypeModel
from submit_api.models.package_metadata import PackageMetadata as PackageMetadataModel
from submit_api.models.package_metadata import PackageMetadataFields
from submit_api.models.queries.package import PackageItemQueries
from submit_api.models.queries.package import PackageSubmissionQueries
from submit_api.models.submission import (
    MAIN_DOCUMENT_SORT_ORDER, SubmissionType, SubmissionStatus, effective_submission_date, is_virus_rejected
)
from submit_api.models.item_type import SubmissionItemType, SubmissionMethod
from submit_api.models.submission_review import SubmissionReviewStatus
from submit_api.models.update_request import UpdateRequestType, UpdateRequestStatus
from submit_api.models.user import UserType
from submit_api.services import authorization
from submit_api.services.activity_log_service import ActivityLogService
from submit_api.services.geo import GeoService
from submit_api.services.email_queue_service import SubmitEmailQueueService
from submit_api.utils.constants import (
    GIS_ITEM_TYPE_NAME,
    REPORTS_FOLDER,
    MANAGEMENT_PLAN_RESUBMISSION_REQUEST_EMAIL_TEMPLATE,
    MANAGEMENT_PLAN_UPDATE_REQUEST_CREATED_EMAIL_TEMPLATE,
    SUBMISSION_ACKNOWLEDGED_CONFIRMATION_EMAIL_TEMPLATE,
    SUBMISSION_WITHDRAWN_CONFIRMATION_EMAIL_TEMPLATE,
)
from submit_api.utils.submission_validation import (
    MISSING_PACKAGE_FILE_MESSAGE,
    MISSING_SECTION_FILE_MESSAGE,
)
from submit_api.utils.token_info import TokenInfo
from submit_api.services.management_plan_requirements import PlanKey, prepare_package
from submit_api.services.package_version_service import PackageVersionService

# A decision date can be a day ahead of the server's UTC clock for a user in the far east, so a date
# up to the largest UTC offset ahead is not treated as being in the future.
MAX_UTC_OFFSET = timedelta(hours=14)

# Package statuses that mean an EA Revised Application has already been decided.
REVISED_APPLICATION_DECIDED_STATUSES = (PackageStatus.ACCEPTED, PackageStatus.NOT_ACCEPTED)

# Canonical chip display order (D9).
# Primary status first, then review stream, then overlays last.
# Rule: Passed Consultation Check must never sort before Under Consultation Check.
CANONICAL_STATUS_ORDER = (
    # Primary / base statuses
    'NEW', 'CREATED', 'IN_PROGRESS', 'SUBMITTED', 'NEW_SUBMISSION', 'RESUBMITTED',
    # Terminal outcomes
    'APPROVED', 'ACCEPTED', 'SATISFIED', 'REVIEWED', 'PROVIDED', 'NO_REVISION_REQUIRED',
    'VERIFIED', 'ACKNOWLEDGED', 'UPLOADED_BY_EAO', 'NOT_APPROVED', 'NOT_ACCEPTED', 'REVIEW_REJECTED', 'WITHDRAWN',
    # Review stream statuses
    'UNDER_CONSULTATION_CHECK', 'PASSED_CONSULTATION_CHECK',
    'UNDER_REVIEW', 'AWAITING_MANAGER_APPROVAL',
    # Acknowledgement stream
    'INTERNAL_VERIFICATION', 'READY_FOR_ACKNOWLEDGEMENT', 'READY_FOR_APPROVAL',
    # Overlays (always last)
    'UPDATE_REQUESTED', 'REVISION_REQUIRED', 'REVISION_REQUESTED', 'UPDATED',
)


class PackageService:  # pylint: disable=too-many-public-methods
    """Package management service."""

    @staticmethod
    def _get_status_mapping(version):
        """Get the package status mapping dictionary."""
        return {
            # work related package statuses
            PackageStatus.NEW.value: {
                UserType.PROPONENT: PackageStatus.NEW.value,
                # Version 1 is a brand-new package: EAO sees "Created".
                # A later version is created via the "+ Create New" button on an
                # already-approved package, so the EAO should see "New" as well.
                UserType.STAFF: (PackageStatus.CREATED.value if version == 1
                                 else PackageStatus.NEW.value)
            },
            PackageStatus.IN_PROGRESS.value: {
                UserType.PROPONENT: PackageStatus.IN_PROGRESS.value,
                UserType.STAFF: PackageStatus.CREATED.value
            },
            PackageStatus.SUBMITTED.value: {
                UserType.PROPONENT: PackageStatus.SUBMITTED.value,
                UserType.STAFF: (PackageStatus.NEW_SUBMISSION.value if version == 1
                                 else PackageStatus.RESUBMITTED.value)
            },
            PackageStatus.INTERNAL_VERIFICATION.value: {
                UserType.PROPONENT: PackageStatus.SUBMITTED.value,
                UserType.STAFF: PackageStatus.INTERNAL_VERIFICATION.value
            },
            PackageStatus.VERIFIED.value: {
                UserType.PROPONENT: PackageStatus.SUBMITTED.value,
                UserType.STAFF: PackageStatus.VERIFIED.value
            },
            PackageStatus.READY_FOR_ACKNOWLEDGEMENT.value: {
                UserType.PROPONENT: PackageStatus.SUBMITTED.value,
                UserType.STAFF: PackageStatus.READY_FOR_ACKNOWLEDGEMENT.value
            },
            PackageStatus.ACKNOWLEDGED.value: {
                UserType.PROPONENT: PackageStatus.ACKNOWLEDGED.value,
                UserType.STAFF: PackageStatus.ACKNOWLEDGED.value
            },
            PackageStatus.READY_FOR_APPROVAL.value: {
                UserType.PROPONENT: PackageStatus.ACKNOWLEDGED.value,
                UserType.STAFF: PackageStatus.READY_FOR_APPROVAL.value
            },
            PackageStatus.APPROVED.value: {
                UserType.PROPONENT: PackageStatus.APPROVED.value,
                UserType.STAFF: PackageStatus.APPROVED.value
            },
            PackageStatus.NOT_APPROVED.value: {
                UserType.PROPONENT: PackageStatus.NOT_APPROVED.value,
                UserType.STAFF: PackageStatus.NOT_APPROVED.value
            },
            PackageStatus.NOT_ACCEPTED.value: {
                UserType.PROPONENT: PackageStatus.NOT_ACCEPTED.value,
                UserType.STAFF: PackageStatus.NOT_ACCEPTED.value
            },
            # end work related package statuses
            PackageStatus.PARTIALLY_COMPLETED.value: {
                UserType.PROPONENT: PackageStatus.PARTIALLY_COMPLETED.value,
                UserType.STAFF: PackageStatus.CREATED.value if version == 1 else ''
            },
            PackageStatus.COMPLETED.value: {
                UserType.PROPONENT: PackageStatus.COMPLETED.value,
                UserType.STAFF: PackageStatus.CREATED.value if version == 1 else ''
            },
            PackageStatus.UNDER_REVIEW.value: {
                UserType.PROPONENT: PackageStatus.UNDER_REVIEW.value,
                UserType.STAFF: PackageStatus.UNDER_REVIEW.value
            },
            PackageStatus.UNDER_CONSULTATION_CHECK.value: {
                UserType.PROPONENT: PackageStatus.UNDER_CONSULTATION_CHECK.value,
                UserType.STAFF: PackageStatus.UNDER_CONSULTATION_CHECK.value
            },
            PackageStatus.CC_AWAITING_MANAGER_APPROVAL.value: {
                UserType.PROPONENT: PackageStatus.UNDER_CONSULTATION_CHECK.value,
                UserType.STAFF: PackageStatus.AWAITING_MANAGER_APPROVAL.value
            },
            PackageStatus.MP_AWAITING_MANAGER_APPROVAL.value: {
                UserType.PROPONENT: PackageStatus.UNDER_REVIEW.value,
                UserType.STAFF: PackageStatus.AWAITING_MANAGER_APPROVAL.value
            },
            PackageStatus.IEM_AWAITING_MANAGER_APPROVAL.value: {
                UserType.PROPONENT: PackageStatus.UNDER_REVIEW.value,
                UserType.STAFF: PackageStatus.AWAITING_MANAGER_APPROVAL.value
            },
            PackageStatus.REVIEW_REJECTED.value: {
                UserType.PROPONENT: PackageStatus.REVISION_REQUIRED.value,
                UserType.STAFF: PackageStatus.REVIEW_REJECTED.value
            },
            PackageStatus.REVISION_REQUIRED.value: {
                UserType.PROPONENT: PackageStatus.REVISION_REQUIRED.value,
                UserType.STAFF: NonCanonicalPackageStatus.REVISION_REQUESTED.value
            },
            PackageStatus.SATISFIED.value: {
                UserType.PROPONENT: PackageStatus.NO_REVISION_REQUIRED.value,
                UserType.STAFF: PackageStatus.SATISFIED.value
            },
            PackageStatus.REVIEWED.value: {
                UserType.PROPONENT: PackageStatus.REVIEWED.value,
                UserType.STAFF: PackageStatus.REVIEWED.value
            },
            PackageStatus.PROVIDED.value: {
                UserType.PROPONENT: PackageStatus.PROVIDED.value,
                UserType.STAFF: PackageStatus.PROVIDED.value
            },
            PackageStatus.WITHDRAWN.value: {
                UserType.PROPONENT: PackageStatus.WITHDRAWN.value,
                UserType.STAFF: PackageStatus.WITHDRAWN.value
            }
        }

    @staticmethod
    def _map_canonical_statuses(package, user_type, package_status_mapping):
        """Map canonical statuses based on user type."""
        new_status = []
        # A package only a virus-rejected document holds back is shown as already released.
        # Its stored status is not rewritten; the next document status change recalculates it.
        statuses = PackageService._statuses_once_virus_rejections_are_ignored(package) or package.status
        for status in statuses:
            status_value = status.value if hasattr(status, 'value') else status
            if status_value in package_status_mapping:
                mapped_status = package_status_mapping[status_value][user_type]
                if mapped_status:
                    new_status.append(mapped_status)
            else:
                new_status.append(status_value)
        return new_status

    @staticmethod
    def _check_item_conditions(package):
        """Check for revision required and updated submission conditions."""
        has_revision_required = False
        has_updated_submission = False

        for item in package.items:
            if item.status.value == 'REVISION_REQUIRED':
                has_revision_required = True

            for submission in item.submissions:
                if PackageService._is_unverified_change(submission):
                    has_updated_submission = True
                    break

            if has_revision_required and has_updated_submission:
                break

        return has_revision_required, has_updated_submission

    @staticmethod
    def _is_unverified_change(submission):
        """Return True when a submission is a changed document that staff have not verified yet.

        Replaced (inactive), deleted and virus-rejected documents cannot be verified, so
        they never hold the "Updated" overlay.
        """
        if not (submission.is_updated and submission.status.value == 'SUBMITTED'):
            return False
        if submission.active is False or submission.deleted is True:
            return False
        return not is_virus_rejected(submission)

    @staticmethod
    def _resolve_updated_overlay(package, has_updated_submission, has_open_update_request):
        """Decide whether the "Updated" overlay applies once update requests are considered.

        Work-related packages (EA workflows):
        - An open update request takes priority, so "Update Requested" shows instead of "Updated".
        - A request the proponent has answered (pending review) keeps "Updated" showing until
          staff accept it, even when every changed document is already verified.
        Other packages (Management Plans, IEM) keep the original behaviour.
        """
        if not package.account_project_work_id:
            return has_updated_submission
        if has_open_update_request:
            return False
        has_pending_review_request = any(
            ur.active and ur.status == UpdateRequestStatus.PENDING_REVIEW.value
            and ur.type == UpdateRequestType.UPDATE
            for ur in package.update_requests
        )
        return has_updated_submission or has_pending_review_request

    @staticmethod
    def _add_noncanonical_statuses(new_status, has_open_update_request, has_updated_submission,
                                   has_revision_required, user_type):
        """Add noncanonical statuses to the status list.

        Suppression rules (D16):
        - When UPDATED is present, UPDATE_REQUESTED and REVISION are hidden.
        - Per-audience: entity sees REVISION_REQUIRED, EAO sees REVISION_REQUESTED.
        """
        if has_updated_submission:
            # Updated suppresses both Update Requested and Revision overlays
            new_status.append(NonCanonicalPackageStatus.UPDATED.value)
        else:
            if has_open_update_request:
                new_status.append(NonCanonicalPackageStatus.UPDATE_REQUESTED.value)
            if has_revision_required:
                status_to_add = (NonCanonicalPackageStatus.REVISION_REQUIRED.value
                                 if user_type == UserType.PROPONENT
                                 else NonCanonicalPackageStatus.REVISION_REQUESTED.value)
                new_status.append(status_to_add)

    @staticmethod
    def _deduplicate_statuses(statuses):
        """Deduplicate statuses while preserving order."""
        seen = set()
        deduped = []
        for status in statuses:
            if status and status not in seen:
                seen.add(status)
                deduped.append(status)
        return deduped

    @staticmethod
    def _sort_statuses(statuses):
        """Sort statuses in canonical D9 order."""
        max_index = len(CANONICAL_STATUS_ORDER)
        return sorted(
            statuses,
            key=lambda s: CANONICAL_STATUS_ORDER.index(s) if s in CANONICAL_STATUS_ORDER else max_index
        )

    @staticmethod
    def _get_newest_main_report_submission(package):
        """Return the newest main (reports-folder) document submission, or None.

        Supporting documents never drive the Regulated Party card status, so only
        documents in the primary REPORTS_FOLDER are considered. The newest one by
        submission date wins.
        """
        main_documents = [
            submission
            for item in package.items
            for submission in item.submissions
            if submission.type == SubmissionType.DOCUMENT
            and submission.active and not submission.deleted
            and submission.submitted_document
            and submission.submitted_document.folder == REPORTS_FOLDER
        ]
        if not main_documents:
            return None
        # EAO-uploaded documents count from the date the EAO received them, so a
        # document received earlier never overtakes a newer one.
        return max(
            main_documents,
            key=lambda s: (effective_submission_date(s) or date.min, s.created_date),
        )

    @staticmethod
    def _map_report_document_status_for_proponent(submission):
        """Map a main report document's status to its Regulated Party card badge.

        - EAO-uploaded (SUBMIT-1041) wins and shows UPLOADED_BY_EAO.
        - A verified document shows VERIFIED, an acknowledged one ACKNOWLEDGED.
        - Ready for Acknowledgement is never surfaced to the Regulated Party.
        """
        if getattr(submission, "is_eao_uploaded", False):
            return PackageStatus.UPLOADED_BY_EAO.value

        status = submission.status.value \
            if isinstance(submission.status, SubmissionStatus) else submission.status

        if status == SubmissionStatus.ACKNOWLEDGED.value:
            return PackageStatus.ACKNOWLEDGED.value
        if status == SubmissionStatus.VERIFIED.value:
            return PackageStatus.VERIFIED.value
        # SUBMITTED/PENDING.
        return PackageStatus.SUBMITTED.value

    @staticmethod
    def _calculate_report_card_statuses(package):
        """Derive the Regulated Party report card status from the newest main document.

        Returns an empty list when no main report document has been submitted, so
        the card renders the "None" placeholder.
        """
        newest_main = PackageService._get_newest_main_report_submission(package)
        if newest_main is None:
            return []

        return [PackageService._map_report_document_status_for_proponent(newest_main)]

    @staticmethod
    def _calculate_report_staff_card_statuses(package):
        """Derive the EAO report card status.

        Returns:
            [NEW_SUBMISSION] for any unverified holder filing in Other Reports.
            [UPLOADED_BY_EAO] for listed reports when EAO uploaded the newest main document, matching the
            Regulated Party card, even if an older document is still unverified,
            [] when no document has been submitted (card shows "-"),
            [NEW_SUBMISSION] while any Regulated Party document is still unverified,
            None when every Regulated Party document is processed, so the caller keeps
            the package-level verified/acknowledged mapping.
        """
        # Other Reports can contain independent filings waiting for staff review.
        if getattr(package, "is_other_reports", False) is True and any(
            doc.report_group_id and not doc.is_eao_uploaded and doc.status == SubmissionStatus.SUBMITTED
            and not is_virus_rejected(doc)
            for item in package.items for doc in item.submissions
        ):
            return [PackageStatus.NEW_SUBMISSION.value]

        newest_main = PackageService._get_newest_main_report_submission(package)
        if getattr(newest_main, "is_eao_uploaded", False):
            return [PackageStatus.UPLOADED_BY_EAO.value]

        documents = [
            submission
            for item in package.items
            for submission in item.submissions
            if submission.type == SubmissionType.DOCUMENT
            and submission.active and not submission.deleted
        ]
        submitted = [s for s in documents if not getattr(s, "is_eao_uploaded", False)]
        # Virus-rejected documents cannot be verified, so they never count as unverified.
        statuses = [
            s.status.value if isinstance(s.status, SubmissionStatus) else s.status
            for s in submitted
            if not is_virus_rejected(s)
        ]
        statuses = [status for status in statuses if status != SubmissionStatus.PENDING.value]
        if not statuses:
            # Only EAO-uploaded documents: the card reads "Uploaded by EAO".
            if len(submitted) < len(documents):
                return [PackageStatus.UPLOADED_BY_EAO.value]
            return []
        if SubmissionStatus.SUBMITTED.value in statuses:
            return [PackageStatus.NEW_SUBMISSION.value]
        return None

    @staticmethod
    def calculate_package_statuses(package, user_type):
        """Calculate complete package status list including noncanonical statuses.

        Optimized to process all data in a single pass to avoid unnecessary iterations.
        Includes canonical status mapping based on user type and version.

        Args:
            package: Package model object with items and update_requests loaded
            user_type: UserType enum value (STAFF or PROPONENT)

        Returns:
            list: Complete list of status strings including noncanonical statuses
        """
        if user_type not in [UserType.PROPONENT, UserType.STAFF]:
            return [status.value if hasattr(status, 'value') else status for status in package.status]

        # Regulated Party report/notification cards show the badge of the newest
        # main document only (SUBMIT-1027), which differs from the whole-package
        # aggregation used elsewhere.
        is_report_package = bool(package.type and package.type.name in REPORT_RELATED_TYPES)
        if user_type == UserType.PROPONENT and is_report_package:
            return PackageService._calculate_report_card_statuses(package)

        # The EAO report card shows Uploaded by EAO when EAO uploaded the newest main
        # document, else New Submission while any Regulated Party document is unverified.
        # That follows the documents, not the package aggregate, which
        # becomes INTERNAL_VERIFICATION (shown as "-") once only some are verified.
        if user_type == UserType.STAFF and is_report_package:
            staff_statuses = PackageService._calculate_report_staff_card_statuses(package)
            if staff_statuses is not None:
                return staff_statuses

        version = package.version.version if package.version else 1
        package_status_mapping = PackageService._get_status_mapping(version)
        new_status = PackageService._map_canonical_statuses(package, user_type, package_status_mapping)

        has_revision_required, has_updated_submission = PackageService._check_item_conditions(package)
        has_open_update_request = any(
            ur.active and ur.status == 'OPEN' and ur.type == UpdateRequestType.UPDATE
            for ur in package.update_requests
        )
        has_open_review_request = any(
            ur.active and ur.status == 'OPEN' and ur.type == UpdateRequestType.REVIEW
            for ur in package.update_requests
        )
        # A REVIEW-type open request also signals revision required (for the new version package)
        if has_open_review_request:
            has_revision_required = True

        has_updated_submission = PackageService._resolve_updated_overlay(
            package, has_updated_submission, has_open_update_request
        )

        PackageService._add_noncanonical_statuses(
            new_status, has_open_update_request, has_updated_submission,
            has_revision_required, user_type
        )

        return PackageService._sort_statuses(PackageService._deduplicate_statuses(new_status))

    @classmethod
    def get_package_by_id(cls, package_id):
        """Get package by id."""
        authorization.has_access_to_package(package_id)
        package = PackageModel.get_package_by_id_with_items(package_id)
        return package

    @staticmethod
    def _statuses_once_virus_rejections_are_ignored(package):
        """Return the status a package is shown with when only a virus-rejected document holds it back.

        The scan result is written outside the API, so nothing recalculates the stored
        status when a document is rejected after the others were verified. The stored
        status is left as it is and the displayed one is worked out here instead.

        Returns None when the package is not held in internal verification by a
        rejected document, so the stored status stands.
        """
        if not package:
            return None
        stored_statuses = [
            status.value if isinstance(status, PackageStatus) else status for status in package.status or []
        ]
        if stored_statuses != [PackageStatus.INTERNAL_VERIFICATION.value]:
            return None
        has_rejected_document = any(
            submission.active and not submission.deleted
            and submission.type == SubmissionType.DOCUMENT and is_virus_rejected(submission)
            for item in package.items
            for submission in item.submissions
        )
        if not has_rejected_document:
            return None
        new_statuses = PackageSubmissionQueries.aggregate_submission_statuses(package)
        if not new_statuses or new_statuses == [PackageStatus.INTERNAL_VERIFICATION.value]:
            return None
        return new_statuses

    @classmethod
    def create_new_package_from_original(cls, current_package_id, session):
        """Create a new package version."""
        return PackageVersionService.create_new_package_version(current_package_id, session)

    @classmethod
    def create_first_package(cls, account_project_id, request_data):
        """Create a package for a configured submission type."""
        package_type = cls._resolve_package_type(request_data)
        if not package_type:
            raise BadRequestError("Invalid package type.")
        if package_type.is_named_submission and not (request_data.get("name") or "").strip():
            raise UnprocessableEntityError("Enter the name of your submission.")
        with session_scope() as session:
            return cls._create_first_version(session, account_project_id, request_data, package_type)

    @staticmethod
    def _resolve_package_type(request_data):
        """Find the package type a create request refers to.

        Package type names are not unique, so the type is identified by name plus a phase. Same-name types never
        share a phase, so the phase picks one row:
        1. ``type_id`` (internal callers that already hold the row),
        2. the name with the ``phase_id`` sent by the client, which must be one of the type's mapped phases,
        3. the name with the current phase of the work the package belongs to,
        4. the name alone, which must match exactly one package type.
        Raises BadRequestError when the phase is not mapped or the name is ambiguous, so no package is created
        on an arbitrary type.
        """
        if request_data.get("type_id"):
            return PackageTypeModel.find_by_id(request_data["type_id"])
        name = request_data.get("type")
        requested_phase_id = request_data.get("phase_id")
        phase_id = requested_phase_id
        if phase_id is None:
            work_id = request_data.get("account_project_work_id")
            account_project_work = AccountProjectWorkModel.find_by_id(work_id) if work_id else None
            work = account_project_work.work if account_project_work else None
            phase_id = work.current_phase_id if work else None

        matches = PackageTypeModel.find_for_work_phase(name, phase_id)
        if len(matches) > 1:
            raise BadRequestError(f"Package type '{name}' is ambiguous for this phase. Contact support.")
        if matches:
            return matches[0]
        if requested_phase_id is not None:
            raise BadRequestError(f"Package type '{name}' is not available in this phase.")
        return PackageTypeModel.find_unique_by_name(name)

    @classmethod
    def _create_first_version(cls, session, account_project_id, payload, package_type):
        """Create the package, metadata and items together."""
        package = cls._create_package(session, account_project_id, payload, package_type)
        if package_type.versioning_enabled:
            version = cls._create_package_version(session, original_package_id=package.id, version=1)
            package.version_id = version.id
        cls._create_package_metadata(session, package.id, payload.get("metadata"))
        cls._create_items(session, package.id, package_type)
        return package

    @classmethod
    def start_management_plan(cls, account_project_id, selection):
        """Open a started plan locally, or create it using the current Conditions record."""
        key = PlanKey.from_condition(selection["type"], selection)
        if key is None:
            raise BadRequestError("Select a condition number and plan name.")
        package_type = PackageTypeModel.find_by_name_and_phase_ids(key.package_type, set())
        if not package_type:
            raise BadRequestError("Invalid management plan type.")
        project = AccountProject.find_by_id(account_project_id)
        if not project:
            raise ResourceNotFoundError("Account project not found.")

        existing = cls._find_started_plan(project.id, package_type.id, key)
        if existing:
            return existing, False
        payload = prepare_package(project.project, key, selection["supporting_condition_numbers"])

        with session_scope() as session:
            # The Conditions request runs outside the lock. Another administrator may
            # have started this plan while it was in flight, so check again under lock.
            session.query(AccountProject.id).filter_by(id=project.id).with_for_update().one()
            existing = cls._find_started_plan(project.id, package_type.id, key, allow_name_fallback=True)
            if existing:
                return existing, False
            return cls._create_first_version(session, project.id, payload, package_type), True

    @staticmethod
    def _find_started_plan(account_project_id, type_id, key, allow_name_fallback=False):
        """Match the original package's main condition, then open its latest version."""
        snapshots = (
            db.session.query(PackageModel.id, PackageModel.name, PackageMetadataModel.json)
            .filter(PackageModel.account_project_id == account_project_id, PackageModel.type_id == type_id,
                    PackageModel.is_deleted.is_(False))
            .join(PackageMetadataModel, PackageMetadataModel.package_id == PackageModel.id)
            .outerjoin(PackageVersionModel, PackageModel.version_id == PackageVersionModel.id)
            .filter(PackageModel.version_id.is_(None) | (PackageVersionModel.version == 1))
        )
        matches = []
        for package_id, name, metadata in snapshots:
            main = (metadata or {}).get("main_condition")
            if PlanKey.from_condition(key.package_type, main, name) == key:
                matches.append((package_id, bool(main.get("plan_name"))))
        if not matches:
            return None
        if len(matches) > 1:
            raise ResourceExistsError("Multiple existing packages match this requirement. Contact the EAO.")
        original_id, has_snapshot_name = matches[0]
        # Always count historical matches, but only open a name-only match after certificate validation.
        if not has_snapshot_name and not allow_name_fallback:
            return None
        latest = PackageModel.get_all_latest_packages_by_original_package_ids([original_id])
        return latest[0] if latest else PackageModel.find_by_id(original_id)

    @classmethod
    def create_report_package(cls, session, account_project_id, obligation=None):
        """Create a Report package for a synced obligation or the project's Other Reports collection."""
        name = (obligation.display_name or obligation.report_type or "Report") if obligation else (
            "Other Reports & Recurring Submissions"
        )
        package_type = PackageTypeModel.find_unique_by_name(PackageTypeEnum.REPORT.value)
        if not package_type:
            raise BadRequestError(
                f"Package type '{PackageTypeEnum.REPORT.value}' is not configured."
            )

        package = PackageModel(
            account_project_id=account_project_id,
            name=name,
            type_id=package_type.id,
            project_report_id=obligation.id if obligation else None,
            is_other_reports=obligation is None,
            status=[PackageStatus.NEW.value],
        )
        session.add(package)
        session.flush()

        cls._create_package_metadata(session, package.id, None)
        cls._create_items(session, package.id, package_type)
        return package

    @staticmethod
    def _create_package(session, account_project_id, request_data, package_type):
        """Create a new package."""
        current_app.logger.info(f"Creating a new package for account project {account_project_id}")
        package_data = {
            "account_project_id": account_project_id,
            "name": request_data.get("name"),
            "description": request_data.get("description"),
            "type_id": package_type.id,
        }
        if status := request_data.get("status"):
            package_data["status"] = status

        # Use account_project_work_id from request if provided
        if request_data.get("account_project_work_id"):
            package_data["account_project_work_id"] = request_data.get("account_project_work_id")
            # Set NEW status for work-related packages
            if not package_data.get("status"):
                package_data["status"] = [PackageStatus.NEW.value]
                work_id = request_data.get('account_project_work_id')
                current_app.logger.info(
                    f"Setting NEW status for work-related package with work_id: {work_id}"
                )
            current_app.logger.info(
                f"Using account_project_work_id from request: {request_data.get('account_project_work_id')}"
            )
        # Otherwise, try to find it automatically if package type has a phase
        elif package_type.has_phase:
            # Find the account_project_work whose current phase is the package type's start or end phase
            account_project_works = AccountProjectWorkModel.find_by_account_project_id(account_project_id)
            for apw in account_project_works:
                phase = apw.work.current_phase if apw.work else None
                if phase and phase.enable_submit and package_type.matches_phase(phase.id):
                    package_data["account_project_work_id"] = apw.id
                    current_app.logger.info(
                        f"Auto-associating package with work {apw.work_id} (phase: {apw.work.current_phase_id})"
                    )
                    break

        package = PackageModel(**package_data)
        session.add(package)
        session.flush()
        current_app.logger.info(f"Created package {package.id} for account project {account_project_id}")
        return package

    @classmethod
    def create_new_package_version_with_contacts(cls, package_id):
        """Create a new package version with contact information and cleanup."""
        with session_scope() as session:
            current_app.logger.info(f"Creating new package version for package {package_id}")

            original_package = PackageModel.find_by_id(package_id)
            if not original_package:
                raise ResourceNotFoundError(f"Package {package_id} not found")
            original_package.ensure_not_archived()

            new_package = cls.create_new_package_from_original(package_id, session)

            PackageVersionService.copy_contact_information(original_package, new_package)

            PackageVersionService.deactivate_update_requests(original_package.id, session, original_package)

            # Only invite the holder to resubmit when EAO staff create the new version;
            # a holder creating their own new version must not trigger the email.
            creator = User.get_by_guid(TokenInfo.get_username())
            if creator and creator.type == UserType.STAFF:
                PackageVersionService.create_email_queue(
                    new_package.id,
                    MANAGEMENT_PLAN_RESUBMISSION_REQUEST_EMAIL_TEMPLATE,
                    session=session
                )
            # Set up the submitter information from the original package
            if original_package.submitted_by:
                # Get the user by auth_guid
                user = User.get_by_guid(original_package.submitted_by)
                if user:
                    new_package.submitted_by = user.auth_guid

            # Update item and package statuses. A withdrawn package keeps its status: it is only the
            # latest version again because the draft its withdrawal created was deleted.
            if PackageStatus.WITHDRAWN not in original_package.status:
                items_to_update = cls._get_items_to_mark_review_not_completed(original_package.items)
                cls._update_items_status(items_to_update, ItemStatus.REVIEW_NOT_COMPLETED.value, session)
                cls._update_package_status(original_package.id, session, original_package)

            ActivityLogService.log_activity(
                entity_id=(
                    original_package.version.original_package_id
                    if original_package.version else original_package.id
                ),
                action=ActivityActionType.RESUBMISSION_INVITATION.value,
                entity_version=original_package.version.version if original_package.version else 1,
                session=session
            )

            session.add(new_package)
            session.flush()

            current_app.logger.info(f"New package version created for {new_package.name}")
            return new_package

    @staticmethod
    def _create_package_metadata(session, package_id, metadata):
        """Create package metadata."""
        current_app.logger.info(f"Creating metadata for package {package_id}")
        package_metadata = PackageMetadataModel(
            package_id=package_id, json=metadata
        )
        session.add(package_metadata)
        current_app.logger.info(f"Created metadata for package {package_id}")

    @staticmethod
    def _update_package_metadata(session, package_id, metadata_updates):
        """Update specific fields in package metadata by package ID."""
        # Retrieve the existing package metadata
        package_metadata = PackageMetadataModel.get_by_package_id(package_id)

        if not package_metadata:
            raise ValueError(f"Package metadata for package_id {package_id} does not exist.")

        metadata = package_metadata.json or {}
        new_metadata = {**metadata, **metadata_updates}

        # Add the updated metadata back to the session
        package_metadata.json = new_metadata
        session.add(package_metadata)

    @classmethod
    def _create_package_version(cls, session, original_package_id, version=1):
        """Create a new package version."""
        current_app.logger.info(f"Creating a new package version for package {original_package_id}")
        package_version = PackageVersionModel(
            original_package_id=original_package_id,
            version=version
        )
        session.add(package_version)
        session.flush()
        current_app.logger.info(f"Created package version {package_version.id} for package {original_package_id}")
        return package_version

    @classmethod
    def get_all_package_versions_by_original_package_id(cls, original_package_id):
        """Get all package versions by original package id."""
        return PackageVersionModel.get_live_by_original_package_id(original_package_id)

    @staticmethod
    def _create_items(session, package_id, package_type):
        """Create items for the package."""
        current_app.logger.info(f"Creating items for package {package_id}")
        package_item_types = PackageItemTypeModel.get_by_package_type_id(package_type.id)

        item_type_to_package_item_type = {
            pit.item_type_id: pit for pit in package_item_types
        }

        for item_type in package_type.item_types:
            current_app.logger.info(f"Creating item for package {package_id} with item type {item_type.name}")
            package_item_type = item_type_to_package_item_type.get(
                item_type.id)
            if package_item_type:
                item = ItemModel(
                    package_id=package_id,
                    type_id=item_type.id,
                    sort_order=package_item_type.sort_order
                )
                session.add(item)
                (current_app.logger
                 .info(f"Created item {item.id} for package {package_id} with item type {item_type.name}"))
        current_app.logger.info(f"Created items for package {package_id}")
        session.flush()

    @classmethod
    def _get_required_items(cls, package):
        """Get required items for a package based on package_item_types configuration."""
        package_item_types = PackageItemTypeModel.get_by_package_type_id(package.type_id)
        required_item_type_ids = {
            pit.item_type_id for pit in package_item_types if pit.is_required
        }
        return [item for item in package.items if item.type_id in required_item_type_ids]

    @classmethod
    def _get_and_validate_complete_package(cls, package_id) -> PackageModel:
        """Retrieve and validate that all required items in the package are completed."""
        package = PackageModel.find_by_id(package_id)
        if not package or package.is_deleted:
            raise ResourceNotFoundError("Package not found")
        package.ensure_not_archived()

        if package.is_other_reports is True:
            raise BadRequestError("File each Other Reports submission using its upload form.")

        # Report obligations reuse one package for every submission of a recurring
        # report/phase, so each submit (first or subsequent) is validated the same
        # way: it must include a main report/notification document. The
        # update-request-gated resubmit rules do not apply.
        if package.type.name in REPORT_RELATED_TYPES:
            cls._validate_report_submission(package)
            current_app.logger.info(f"Report package {package_id} is ready to submit")
            return package

        if package.submitted_on:
            return cls._validate_package_for_resubmit(package)

        cls._validate_completeness(package)
        current_app.logger.info(f"Package {package_id} is ready to submit")
        return package

    @classmethod
    def _validate_report_submission(cls, package):
        """Validate a report obligation submission has a main document."""
        has_main_document = any(
            submission.sort_order == MAIN_DOCUMENT_SORT_ORDER
            for submission in cls._get_document_submissions_from_package(package)
        )
        if not has_main_document:
            current_app.logger.info(
                f"Report package {package.id} has no main document"
            )
            raise BadRequestError("Please upload a document.")

    @classmethod
    def _validate_completeness(cls, package):
        """Validate required main files and ensure the package contains documents.

        Shared validation used for first submission and work-package
        pre-acknowledgement resubmission. Checks that each required document item
        has a main file rather than relying on item
        status, which can be in many valid states (ACKNOWLEDGED, VERIFIED, etc.)
        during resubmission.
        """
        cls._validate_required_main_documents(package)

        document_submissions = cls._get_document_submissions_from_package(package)
        if not document_submissions:
            current_app.logger.info(f"Package {package.id} has no documents")
            raise BadRequestError(MISSING_PACKAGE_FILE_MESSAGE)

    @classmethod
    def _validate_required_main_documents(cls, package):
        """Require a main document for each required document-upload item."""
        for item in cls._get_required_items(package):
            if item.type.submission_method != SubmissionMethod.DOCUMENT_UPLOAD:
                continue

            has_main_document = any(
                # Only the first-priority document satisfies the required main-file check.
                submission.type == SubmissionType.DOCUMENT
                and submission.sort_order == MAIN_DOCUMENT_SORT_ORDER
                and not submission.deleted
                for submission in item.submissions
            )
            if not has_main_document:
                raise BadRequestError(MISSING_SECTION_FILE_MESSAGE)

    @staticmethod
    def _validate_has_new_documents(package):
        """Require at least one new (not yet submitted) document when resubmitting."""
        has_new_document = any(
            submission.type == SubmissionType.DOCUMENT
            and submission.status == SubmissionStatus.PENDING
            and submission.submitted_document_id
            and not submission.deleted
            for item in package.items
            for submission in item.submissions
        )
        if not has_new_document:
            raise BadRequestError(
                "You must have at least one new file added to your package to resubmit your submission package."
            )

    @classmethod
    def _validate_resubmit_not_blocked(cls, package):
        """Refuse a resubmission when the package is decided, withdrawn, completed or locked.

        Types A and B are locked once acknowledged, even if an update request is still open.
        """
        if PackageStatus.APPROVED in package.status:
            raise BadRequestError("Cannot resubmit a package that has been approved")
        if PackageStatus.REJECTED in package.status:
            raise BadRequestError("Cannot resubmit a package that has been rejected")
        if PackageStatus.NOT_APPROVED in package.status:
            raise BadRequestError("Cannot resubmit a package that has not been approved")
        if cls.is_revised_application(package) and cls._is_revised_application_decided(package):
            raise BadRequestError("Cannot resubmit a package that has been accepted or not accepted")
        if PackageStatus.WITHDRAWN in package.status:
            raise BadRequestError("Cannot resubmit a package that has been withdrawn")
        if package.completed_on:
            raise BadRequestError("Cannot resubmit a package that has been completed")
        if PackageStatus.ACKNOWLEDGED in package.status and package.type.locks_on_acknowledgement:
            raise BadRequestError(
                "This package has been acknowledged by the EAO and is locked. It can no longer be resubmitted"
            )

    @classmethod
    def _validate_package_for_resubmit(cls, package) -> PackageModel:
        """Validate resubmission eligibility using the five-rule model (D17).

        Rules:
        0. Types A and B are locked once acknowledged: no resubmission, even with an open update request.
        1. Work packages before acknowledgement: free resubmit with completeness validation.
        2. Work packages after acknowledgement (type C): requires open update request.
        3. MP/IEM packages: always requires open update request.
        4. After failed consultation check: existing update request satisfies rule 3.
        5. After failed MP review / IPD Not Approved: new version goes through
           first-submission path (submitted_on is None), not this method.
        """
        current_app.logger.info(f"Validating package {package.id} for resubmission")
        if not package.submitted_on:
            raise BadRequestError("Cannot resubmit a package that has not been submitted")

        cls._validate_resubmit_not_blocked(package)

        is_work_package = bool(package.account_project_work_id)
        is_acknowledged = PackageStatus.ACKNOWLEDGED in package.status

        # Collect non-closed update requests
        open_update_requests = [
            request for request in package.update_requests
            if request.status != UpdateRequestStatus.ACCEPTED.value
            and request.active
        ]

        if is_work_package:
            # Rule 1: work package pre-acknowledgement - free resubmit with completeness
            if not is_acknowledged:
                cls._validate_completeness(package)
                cls._validate_has_new_documents(package)
                current_app.logger.info(
                    f"Work package {package.id} passes pre-ack resubmission"
                )
                return package

            # Rule 2: work package post-acknowledgement - requires update request
            if not open_update_requests:
                raise BadRequestError(
                    "This package has already been acknowledged by the EAO. Cannot resubmit an "
                    "acknowledged package without an open update request"
                )
            cls._validate_required_main_documents(package)
            cls._validate_no_empty_submissions(package)
        else:
            # Rule 3: MP/IEM packages - always require update request
            if not open_update_requests:
                raise BadRequestError(
                    "Cannot resubmit a package without an open update request"
                )
            cls._validate_required_main_documents(package)
            cls._validate_no_empty_submissions(package)

        current_app.logger.info(f"Package {package.id} is ready to resubmit")
        return package

    @staticmethod
    def _update_package_status(package_id, session, package=None):
        """Update the status of the package based on the statuses of its items."""
        PackageItemQueries.update_package_status(package_id, session, package)

    @staticmethod
    def _get_items_to_mark_review_not_completed(items):
        # When a new package version is created, any reviewable section on the original package
        # that has not reached a terminal review outcome is considered abandoned and must be
        # flagged REVIEW_NOT_COMPLETED. This covers two cases:
        #   - the section is actively being reviewed (UNDER_REVIEW / UNDER_CONSULTATION_CHECK), or
        #   - the section was (re)submitted but review had not started yet (SUBMITTED).
        # so old submissions no longer linger with a stale "Submitted" badge.
        open_review_statuses = (
            ItemStatus.UNDER_REVIEW,
            ItemStatus.UNDER_CONSULTATION_CHECK,
        )
        reviewable_types = (
            SubmissionItemType.CONSULTATION_RECORD.value,
            SubmissionItemType.MANAGEMENT_PLAN_FORM.value,
        )
        return [
            i for i in items
            if i.status in open_review_statuses
            or (i.status == ItemStatus.SUBMITTED and i.type.name in reviewable_types)
        ]

    @staticmethod
    def _update_items_status(items, status, session):
        """Update status of all items in the package."""
        for item in items:
            item.status = status
            session.add(item)
        session.flush()

    @staticmethod
    def _update_review_item(review_item, data, session):
        """Update the status of all items in the package."""
        review_item.status = data.get('status')
        review_item.review_start_date = data.get('review_start_date')
        session.add(review_item)

    @staticmethod
    def _update_cr_status(items, data, session):
        """Update the status of all items in the package."""
        cr_item = next((item for item in items
                        if item.type.name == SubmissionItemType.CONSULTATION_RECORD.value), None)
        if not cr_item:
            raise BadRequestError("Consultation record not found in package")
        if cr_item.status != ItemStatus.SUBMITTED:
            raise BadRequestError("Consultation record in package is not submitted")
        cr_item.status = data.get('status')
        cr_item.review_start_date = data.get('review_start_date')
        session.add(cr_item)

    @staticmethod
    def _update_package_submission_details(package, session):
        """Update package submission details."""
        current_app.logger.info(f"Updating submission details for package {package.id}")
        package.submitted_on = datetime.now(UTC)
        package.submitted_by = TokenInfo.get_username()

        session.add(package)

    @staticmethod
    def _update_submission_status(package, status, session):
        """Update package submission details."""
        if status not in SubmissionStatus.__members__:
            raise BadRequestError("Invalid status")
        for item in package.items:
            for submission in item.submissions:
                if item.type.name == SubmissionItemType.CONSULTATION_RECORD.value \
                        and submission.status == SubmissionStatus.REJECTED:
                    # Skip updating rejected consultation record submissions
                    continue
                submission.status = status
                session.add(submission)

    @staticmethod
    def _update_submission_status_on_resubmit(package, session):
        """Update only PENDING submission statuses to SUBMITTED during resubmission.

        This preserves the status of submissions that have already been processed by staff:
        - VERIFIED, APPROVED, REJECTED, ACKNOWLEDGED statuses are preserved
        - SUBMITTED statuses are preserved (no unnecessary updates)
        - Only PENDING submissions are updated to SUBMITTED
        """
        for item in package.items:
            for submission in item.submissions:
                if submission.status == SubmissionStatus.PENDING:
                    submission.status = SubmissionStatus.SUBMITTED
                    session.add(submission)
        current_app.logger.info(f"Updated PENDING submissions to SUBMITTED for package {package.id}")

    @staticmethod
    def _deactivate_replaced_submissions(package, session):
        """Deactivate replaced submissions."""
        current_app.logger.info(f"Deactivating pending replacement submissions for package {package.id}")
        submissions = [submission for item in package.items for submission in item.submissions]
        pending_submissions = set(submission.root_submission_id for item in package.items for submission
                                  in item.submissions if submission.status == SubmissionStatus.PENDING)

        for submission in submissions:
            if submission.status != SubmissionStatus.PENDING and submission.root_submission_id in pending_submissions:
                submission.active = False
                session.add(submission)

    @staticmethod
    def _deactivate_revision_required_requests(package, session):
        """Move carried REVIEW-type requests to pending review on a within-package resubmission."""
        current_app.logger.info(f"Deactivating revision required requests for package {package.id}")
        revision_required_requests = [request for request in package.update_requests
                                      if request.type == UpdateRequestType.REVIEW]
        for request in revision_required_requests:
            request.status = UpdateRequestStatus.PENDING_REVIEW.value
            session.add(request)

    @staticmethod
    def _close_carried_review_requests(package, session):
        """Close REVIEW-type update requests carried into a new package version on first submission."""
        current_app.logger.info(f"Closing carried review requests for package {package.id}")
        carried_review_requests = [request for request in package.update_requests
                                   if request.type == UpdateRequestType.REVIEW]
        for request in carried_review_requests:
            request.status = UpdateRequestStatus.CLOSED.value
            request.active = False
            session.add(request)

    @staticmethod
    def _update_update_requests(session, package, status, active=True):
        """Update package submission details."""
        current_app.logger.info(f"Updating update requests for package {package.id}")
        revision_required_requests = [request for request in package.update_requests
                                      if request.type == UpdateRequestType.UPDATE]
        for request in revision_required_requests:
            request.status = status
            request.active = active
            session.add(request)

    @staticmethod
    def _get_document_submissions_from_package(package):
        """Get submissions from package."""
        submissions = []
        for item in package.items:
            for submission in item.submissions:
                if submission.type == SubmissionType.DOCUMENT:
                    submissions.append(submission)
        return submissions

    @classmethod
    def submit_package(cls, package_id):
        """Submit the package by updating its status and items."""
        cls._validate_account_user()
        with session_scope() as session:
            package = cls._get_and_validate_complete_package(package_id)
            authorization.check_has_permissions_on_project(
                permissions=[ProponentPermissionsEnum.SUBMIT_PACKAGE.value],
                account_project_ids=[package.account_project_id]
            )
            if GeoService.has_unapproved_uploads_for_package(package_id):
                raise BadRequestError(
                    "All geospatial files must be reviewed and approved before "
                    "submitting the package to the EAO."
                )
            # Report obligations reuse one package across submissions, so every
            # report submit follows the first-submission path (append documents,
            # set SUBMITTED) rather than the update-request-gated resubmit path.
            is_report = package.type.name in REPORT_RELATED_TYPES
            if package.submitted_on and not is_report:
                submitted_package: PackageModel = cls._resubmit_package(package, session)
            else:
                submitted_package: PackageModel = cls._submit_package(package, session)

            return submitted_package

    @classmethod
    def _submit_package(cls, package, session):
        """Submit the package by updating its status and items."""
        # For work-related packages with IN_PROGRESS status, explicitly set to SUBMITTED
        if package.account_project_work_id and PackageStatus.IN_PROGRESS in package.status:
            package.status = [PackageStatus.SUBMITTED.value]
            session.add(package)
            current_app.logger.info(
                f"Changed status from IN_PROGRESS to SUBMITTED for work-related package {package.id}"
            )

        cls._update_items_status(
            package.items, ItemStatus.SUBMITTED.value, session)
        if package.type.name in REPORT_RELATED_TYPES:
            # A report package is reused for every submission of the obligation, so
            # documents staff already verified/acknowledged must keep their status.
            # Only the newly added (PENDING) documents move to SUBMITTED.
            cls._update_submission_status_on_resubmit(package, session)
        else:
            cls._update_submission_status(package, SubmissionStatus.SUBMITTED.value, session)
        cls._update_package_submission_details(package, session)
        cls._close_carried_review_requests(package, session)
        cls._create_email_queue_record(package, session)
        cls._log_activity_submission(package, ActivityActionType.SUBMITTED_TO_EAO.value, session)

        # For work-related packages, update status from submissions
        if package.account_project_work_id:
            PackageSubmissionQueries.update_package_status_from_submissions(package.id, session, package)
        else:
            cls._update_package_status(package.id, session, package)

        return package

    @classmethod
    def _resubmit_package(cls, package, session):
        """Submit the package by updating its status and items."""
        current_app.logger.info(f"Resubmitting package {package.id}")
        if package.completed_on:
            raise BadRequestError("Cannot resubmit a package that has been completed")
        cls._update_package_submission_details(package, session)

        cls._deactivate_replaced_submissions(package, session)
        cls._create_email_queue_record(package, session)
        cls._update_submission_status_on_resubmit(package, session)
        cls._deactivate_revision_required_requests(package, session)
        cls._update_update_requests(session, package, status=UpdateRequestStatus.PENDING_REVIEW.value)
        cls._deactivate_fail_reviews(package, session)
        cls._log_activity_submission(package, ActivityActionType.UPDATED_SUBMISSION.value, session)

        # Update package status from submissions for work-related packages
        # Only update if the package is not already acknowledged
        if package.account_project_work_id and PackageStatus.ACKNOWLEDGED not in package.status:
            PackageSubmissionQueries.update_package_status_from_submissions(package.id, session, package)

        return package

    @classmethod
    def accept_update_request(cls, package_id, update_request_id, verify_documents=False):
        """Accept an update request the proponent has answered.

        On work-related packages, verify_documents also verifies every unverified new or
        replaced document in the package, in any section (SUBMIT-881).
        """
        with session_scope() as session:
            package = cls.get_package_by_id(package_id)
            update_request = UpdateRequestModel.find_by_id(update_request_id)
            cls._validate_accept_update_request(package, update_request)

            # Validate GIS role if update request is for GIS documents
            cls._validate_gis_role_for_existing_update_request(package, update_request)

            update_request = UpdateRequestModel.find_by_id(update_request_id)
            update_request.status = UpdateRequestStatus.ACCEPTED.value
            update_request.active = False
            session.add(update_request)
            cls._reset_is_updated_for_accepted_request(package, update_request, session)

            verified_count = 0
            if verify_documents and package.account_project_work_id:
                verified_count = cls._verify_changed_documents(package, session)
            session.flush()
            if verified_count and PackageStatus.ACKNOWLEDGED not in package.status:
                PackageSubmissionQueries.update_package_status_from_submissions(package.id, session, package)
            current_app.logger.info(
                f"Update request {update_request_id} accepted on package {package_id}; "
                f"{verified_count} documents verified.")

            return package

    @classmethod
    def _verify_changed_documents(cls, package, session):
        """Verify every unverified new or replaced document in the package.

        Matches clicking "Verify" on each document: the status becomes VERIFIED and the
        New Document / New Version badge is cleared. Geospatial files are left for the GIS team
        unless the staff member holds the GIS role. Returns how many documents were verified.
        """
        can_verify_geospatial = authorization.has_gis_access(package)
        verified_count = 0
        for item in package.items:
            if item.type.name == GIS_ITEM_TYPE_NAME and not can_verify_geospatial:
                continue
            for submission in item.submissions:
                if submission.type != SubmissionType.DOCUMENT or not cls._is_unverified_change(submission):
                    continue
                submission.status = SubmissionStatus.VERIFIED
                submission.is_updated = False
                session.add(submission)
                verified_count += 1
        return verified_count

    @classmethod
    def withdraw_update_request(cls, package_id, update_request_id):
        """Withdraw an update request by setting its status to CLOSED."""
        with session_scope() as session:
            package = cls.get_package_by_id(package_id)
            update_request = UpdateRequestModel.find_by_id(update_request_id)
            cls._validate_withdraw_update_request(package, update_request)

            # Validate GIS role if update request is for GIS documents
            cls._validate_gis_role_for_existing_update_request(package, update_request)

            update_request = UpdateRequestModel.find_by_id(update_request_id)
            update_request.status = UpdateRequestStatus.CLOSED.value
            update_request.active = False
            session.add(update_request)
            session.flush()
            return package

    @classmethod
    def _validate_accept_update_request(cls, package, update_request):
        """Validate the accept update request."""
        if not package:
            raise BadRequestError("Package not found")
        package.ensure_not_withdrawn()

        if not update_request:
            raise BadRequestError("Update request not found")
        if update_request.submission_package_id != package.id:
            raise BadRequestError("Update request does not belong to the specified package")
        if update_request.status != UpdateRequestStatus.PENDING_REVIEW.value:
            raise BadRequestError("Update request is not pending review")

    @classmethod
    def _validate_withdraw_update_request(cls, package, update_request):
        """Validate the withdraw update request."""
        if not package:
            raise BadRequestError("Package not found")
        package.ensure_not_withdrawn()

        if not update_request:
            raise BadRequestError("Update request not found")
        if update_request.submission_package_id != package.id:
            raise BadRequestError("Update request does not belong to the specified package")
        if package.type and package.type.name in MANAGEMENT_PLAN_RELATED_TYPES:
            raise BadRequestError("Update requests for this package type cannot be withdrawn")
        if update_request.status != UpdateRequestStatus.OPEN.value:
            raise BadRequestError("Update request can only be withdrawn when status is OPEN")

    @staticmethod
    def _log_activity_submission(package, action, session):
        """Log activity for package submission."""
        ActivityLogService.log_activity(
            entity_id=package.version.original_package_id if package.version else package.id,
            action=action,
            actor_type=ActorTypeEnum.ENTITY.value,
            entity_version=package.version.version if package.version else 1,
            session=session
        )

    @classmethod
    def _deactivate_fail_reviews(cls, package, session):
        """Deactivate all fail reviews for the package."""
        current_app.logger.info(f"Deactivating fail reviews for package {package.id}")
        fail_reviews = [item.review for item in package.items
                        if item.review and item.review.status == SubmissionReviewStatus.REJECTED]
        for review in fail_reviews:
            review.active = False
            session.add(review)

    @classmethod
    def acknowledge_package(cls, package_id):
        """Acknowledge the package.

        Only users with w_extended_edit or full_access can acknowledge packages. On a work package,
        w_edit (Team Member) is enough too.
        """
        with session_scope() as session:
            package = cls.get_package_by_id(package_id)
            if not package:
                raise BadRequestError("Package not found")
            authorization.require_acknowledge_access(bool(package.account_project_work_id), package_id)
            package.ensure_not_withdrawn()

            # Acknowledgement only applies to package types that follow the staged
            # approval workflow (approval types A/B/C).
            if package.type.approval_type not in (
                PackageApprovalType.A,
                PackageApprovalType.B,
                PackageApprovalType.C,
            ):
                raise BadRequestError("This package type does not support acknowledgement.")

            for item in package.items:
                item.status = ItemStatus.ACKNOWLEDGED
                session.add(item)
                # For non-versioned packages, we acknowledge all submitted documents
                if not package.type.versioning_enabled:
                    for submission in item.submissions:
                        # Unsubmitted and virus-rejected documents are left out of the acknowledgement.
                        if (submission.type == SubmissionType.DOCUMENT
                                and submission.status != SubmissionStatus.PENDING
                                and not is_virus_rejected(submission)):
                            submission.status = SubmissionStatus.ACKNOWLEDGED
                            session.add(submission)

            cls._clear_updated_on_acknowledge(package, session)
            if package.type.locks_on_acknowledgement:
                cls._resolve_update_requests_on_acknowledge(package, session)

            if package.type.approval_type == PackageApprovalType.C:
                package.status = [PackageStatus.ACKNOWLEDGED.value, PackageStatus.READY_FOR_APPROVAL.value]
            else:
                package.status = [PackageStatus.ACKNOWLEDGED.value]
            session.add(package)
            ActivityLogService.log_activity(
                entity_id=package.version.original_package_id if package.version else package.id,
                action=ActivityActionType.ACKNOWLEDGED.value,
                entity_version=package.version.version if package.version else 1,
                session=session
            )
            if package.type.name != PackageTypeEnum.MANAGEMENT_PLAN.value:
                SubmitEmailQueueService.queue_package_email(
                    package.id,
                    SUBMISSION_ACKNOWLEDGED_CONFIRMATION_EMAIL_TEMPLATE,
                    session=session,
                    package=package
                )
            session.flush()
            return package

    @classmethod
    def _mark_as_provided(cls, package_id):
        """Complete a management plan or IEM ToE without a review decision."""
        with session_scope() as session:
            package = cls.get_package_by_id(package_id)
            if not package:
                raise ResourceNotFoundError("Package not found")
            if not package.is_provided_plan:
                raise BadRequestError("Only submissions with the 'Provide' purpose can be marked as provided")
            if not package.submitted_on or package.completed_on or PackageStatus.WITHDRAWN in package.status:
                raise BadRequestError("Package must be submitted and not already completed or withdrawn")

            completed_on = datetime.now(UTC)
            for item in package.items:
                if item.type.name in (
                    SubmissionItemType.MANAGEMENT_PLAN_FORM.value,
                    SubmissionItemType.IEM.value,
                    SubmissionItemType.CONSULTATION_RECORD.value,
                ):
                    item.status = ItemStatus.PROVIDED
                    item.reviewed_on = completed_on
                    session.add(item)

            package.completed_on = completed_on
            package.status = [PackageStatus.PROVIDED.value]
            for version in PackageVersionModel.get_all_by_original_package_id(package.version.original_package_id):
                version.package.enforceable = version.package.id == package.id
                session.add(version.package)
            PackageVersionService.deactivate_update_requests(package.id, session, package)
            ActivityLogService.log_activity(
                entity_id=package.version.original_package_id,
                entity_version=package.version.version,
                action=(ActivityActionType.IEM_PROVIDED.value if package.type.name == PackageTypeEnum.IEM.value
                        else ActivityActionType.MP_PROVIDED.value),
                session=session,
            )
            session.add(package)
            session.flush()
            return package

    @staticmethod
    def _has_open_update_requests(package):
        """Check if package has open or pending review update requests."""
        return any(
            ur.active and ur.status in [
                UpdateRequestStatus.OPEN.value,
                UpdateRequestStatus.PENDING_REVIEW.value
            ]
            for ur in package.update_requests
        )

    @staticmethod
    def _reset_is_updated_for_accepted_request(package, accepted_request, session):
        """Reset is_updated on the sections an accepted update request applies to.

        Work-related packages clear only forms in the request's sections: changed documents keep
        New Document / New Version until staff verify them, either one by one or while accepting
        (SUBMIT-881), and forms have no Verify action. Other packages (Management Plans, IEM) have
        no document verification, so they clear the request's sections and every section that has
        no remaining open update request.
        """
        if package.account_project_work_id:
            PackageService._reset_is_updated_for_item_types(
                package, set(accepted_request.submission_item_types or []), session,
                submission_types={SubmissionType.FORM},
            )
            return

        # Subquery: item type IDs that have an OPEN update request for this package
        open_item_type_subquery = (
            session.query(func.unnest(UpdateRequestModel.submission_item_types).label('type_id'))
            .filter(
                UpdateRequestModel.submission_package_id == package.id,
                UpdateRequestModel.active.is_(True),
                UpdateRequestModel.status.in_([
                    UpdateRequestStatus.OPEN.value,
                    UpdateRequestStatus.PENDING_REVIEW.value,
                ]),
            )
            .subquery()
        )

        # Find item type IDs from submissions with is_updated=True that have no OPEN update request
        items_without_open_request = (
            session.query(ItemModel.type_id)
            .join(Submission, Submission.item_id == ItemModel.id)
            .filter(
                ItemModel.package_id == package.id,
                Submission.is_updated.is_(True),
                ~ItemModel.type_id.in_(session.query(open_item_type_subquery.c.type_id)),
            )
            .distinct()
            .all()
        )

        # Combine: items without open request + the accepted request's item types
        types_to_reset = {row[0] for row in items_without_open_request}
        types_to_reset.update(accepted_request.submission_item_types or [])
        PackageService._reset_is_updated_for_item_types(package, types_to_reset, session)

    @staticmethod
    def _reset_is_updated_for_item_types(package, item_type_ids, session, submission_types=None):
        """Reset is_updated to False for the package's submissions in the given item types.

        When submission_types is given, only submissions of those types are reset.
        """
        if not item_type_ids:
            return

        filters = [
            Submission.item_id == ItemModel.id,
            ItemModel.package_id == package.id,
            ItemModel.type_id.in_(item_type_ids),
            Submission.is_updated.is_(True),
        ]
        if submission_types:
            filters.append(Submission.type.in_(submission_types))
        session.query(Submission).filter(*filters).update(
            {Submission.is_updated: False}, synchronize_session='fetch')

    @staticmethod
    def _clear_updated_on_acknowledge(package, session):
        """Clear the "Updated" state once a work-related package is acknowledged.

        Staff acknowledging the package have reviewed every change, so the changed-document
        flags are cleared and any answered (pending review) update request is accepted.
        """
        if not package.account_project_work_id:
            return
        for item in package.items:
            for submission in item.submissions:
                if submission.is_updated:
                    submission.is_updated = False
                    session.add(submission)
        for update_request in package.update_requests:
            if (update_request.active and update_request.type == UpdateRequestType.UPDATE
                    and update_request.status == UpdateRequestStatus.PENDING_REVIEW.value):
                update_request.status = UpdateRequestStatus.ACCEPTED.value
                update_request.active = False
                session.add(update_request)

    @staticmethod
    def _resolve_update_requests_on_acknowledge(package, session):
        """Close every active update request when a Type A or B package is acknowledged.

        Open requests are withdrawn (CLOSED), as if staff withdrew each one, and answered
        (pending review) requests are accepted. Either way the request leaves the package, so
        the "Update Requested" badge goes and the proponent can no longer submit documents.
        """
        for update_request in package.update_requests:
            if update_request.status == UpdateRequestStatus.OPEN.value:
                update_request.status = UpdateRequestStatus.CLOSED.value
            elif update_request.status == UpdateRequestStatus.PENDING_REVIEW.value:
                update_request.status = UpdateRequestStatus.ACCEPTED.value
            else:
                continue
            update_request.active = False
            session.add(update_request)

    @classmethod
    def approve_package(cls, package_id, decision_date=None):
        """Approve the package.

        Only Team Leads and users with full_access role can approve packages.
        Team Members can view, verify, acknowledge, and request updates.
        """
        # Require Team Lead or full_access role for approval
        authorization.require_team_lead_access(package_id)

        with session_scope() as session:
            package = cls.get_package_by_id(package_id)
            if not package:
                raise BadRequestError("Package not found")
            package.ensure_not_withdrawn()

            # Approval only applies to Type C packages.
            if package.type.approval_type != PackageApprovalType.C:
                raise BadRequestError("This package type does not support approval.")

            # Check for open update requests
            if cls._has_open_update_requests(package):
                raise BadRequestError(
                    "Package cannot be approved while there are open update requests. "
                    "Please accept or withdraw all update requests first."
                )

            # Approve all documents
            cls._set_decided_statuses(package, ItemStatus.APPROVED, SubmissionStatus.APPROVED, session)

            package.status = [PackageStatus.APPROVED.value]
            if decision_date is not None:
                package.decision_date = decision_date
            session.add(package)
            session.flush()
            return package

    @staticmethod
    def _set_decided_statuses(package, item_status, submission_status, session):
        """Set the status of every item, and of every document when a document status is given."""
        for item in package.items:
            item.status = item_status
            session.add(item)
            if submission_status is None:
                continue
            for submission in item.submissions:
                if submission.type == SubmissionType.DOCUMENT:
                    submission.status = submission_status
                    session.add(submission)

    @staticmethod
    def _is_revised_application_decided(package):
        """Return True when an accepted or not accepted decision is already recorded on the package."""
        current = {getattr(status, "value", status) for status in package.status}
        return any(status.value in current for status in REVISED_APPLICATION_DECIDED_STATUSES)

    @staticmethod
    def is_revised_application(package):
        """Return True when the package is an EA Revised Application."""
        return bool(package.type) and package.type.name == PackageTypeEnum.REVISED_APPLICATION.value

    @staticmethod
    def _validate_decision_date(decision_date):
        """Require a decision date that is not in the future."""
        if decision_date is None:
            raise BadRequestError("Decision Date is required")
        decided_at = decision_date if decision_date.tzinfo else decision_date.replace(tzinfo=UTC)
        if decided_at > datetime.now(UTC) + MAX_UTC_OFFSET:
            raise BadRequestError("Decision Date cannot be in the future")

    @classmethod
    def _validate_revised_application_decision(cls, package, decision_date):
        """Check that an EA Revised Application can be accepted or not accepted."""
        if not package:
            raise BadRequestError("Package not found")
        package.ensure_not_withdrawn()
        if not cls.is_revised_application(package):
            raise BadRequestError("This package type does not support acceptance.")
        if cls._is_revised_application_decided(package):
            raise BadRequestError("A decision has already been recorded for this package.")
        cls._validate_decision_date(decision_date)
        if cls._has_open_update_requests(package):
            raise BadRequestError(
                "Package cannot be decided while there are open update requests. "
                "Please accept or withdraw all update requests first."
            )

    @classmethod
    def accept_package(cls, package_id, decision_date=None):
        """Accept an EA Revised Application, lock it and record the decision date in the history.

        Only Team Leads and users with full_access role can accept packages.
        """
        authorization.require_team_lead_access(package_id)

        with session_scope() as session:
            package = cls.get_package_by_id(package_id)
            cls._validate_revised_application_decision(package, decision_date)

            cls._set_decided_statuses(package, ItemStatus.ACCEPTED, None, session)

            package.status = [PackageStatus.ACCEPTED.value]
            package.decision_date = decision_date
            session.add(package)

            ActivityLogService.log_activity(
                entity_id=package.version.original_package_id if package.version else package.id,
                action=ActivityActionType.ACCEPTED.value,
                entity_version=package.version.version if package.version else 1,
                visibility=VisibilityTypeEnum.PUBLIC.value,
                decision_date=decision_date,
                session=session
            )
            session.flush()
            return package

    @classmethod
    def refuse_package(cls, package_id, decision_date, reason=None):
        """Do not approve the package (not accepted, for an EA Revised Application)."""
        with session_scope() as session:
            package = cls.get_package_by_id(package_id)
            if not package:
                raise BadRequestError("Package not found")
            package.ensure_not_withdrawn()

            is_revised_application = cls.is_revised_application(package)
            if is_revised_application:
                cls._validate_revised_application_decision(package, decision_date)

            # Check for open update requests
            if cls._has_open_update_requests(package):
                raise BadRequestError(
                    "Package cannot be rejected while there are open update requests. "
                    "Please accept or withdraw all update requests first."
                )

            # Remove all document statuses
            for item in package.items:
                item.status = ItemStatus.NOT_APPROVED
                session.add(item)
                for submission in item.submissions:
                    if submission.type == SubmissionType.DOCUMENT:
                        submission.status = None
                        session.add(submission)

            package.status = [(PackageStatus.NOT_ACCEPTED if is_revised_application
                               else PackageStatus.NOT_APPROVED).value]
            package.decision_date = decision_date
            session.add(package)

            # Cancel all open update requests
            for update_request in package.update_requests:
                update_request.status = UpdateRequestStatus.CLOSED.value
                update_request.active = False
                session.add(update_request)

            # Create new package version
            new_package = cls.create_new_package_from_original(package_id, session)
            if package.submitted_by:
                user = User.get_by_guid(package.submitted_by)
                if user:
                    new_package.submitted_by = user.auth_guid

            # Add works
            new_package.account_project_work = package.account_project_work

            # Log activity. The Revised Application decision is visible to both sides; the schema
            # keeps the reason for staff only.
            decision_action = ActivityActionType.NOT_ACCEPTED if is_revised_application \
                else ActivityActionType.NOT_APPROVED
            ActivityLogService.log_activity(
                entity_id=package.version.original_package_id if package.version else package.id,
                action=decision_action.value,
                entity_version=package.version.version if package.version else 1,
                note=reason,
                decision_date=decision_date,
                visibility=(VisibilityTypeEnum.PUBLIC if is_revised_application
                            else VisibilityTypeEnum.STAFF).value,
                session=session
            )

            session.flush()
            return new_package

    @classmethod
    def withdraw_package(cls, package_id):
        """Withdraw a submitted package."""
        cls._validate_account_user()
        with session_scope() as session:
            package = cls.get_package_by_id(package_id)
            cls._validate_package_for_withdrawal(package)
            authorization.check_has_permissions_on_project(
                permissions=[ProponentPermissionsEnum.SUBMIT_PACKAGE.value],
                account_project_ids=[package.account_project_id]
            )

            # Update package status to WITHDRAWN
            package.status = [PackageStatus.WITHDRAWN]
            session.add(package)

            # Log withdrawal activity
            cls._log_activity_submission(package, ActivityActionType.WITHDRAWN.value, session)

            # Create new package version (Package 2)
            new_package = PackageVersionService.create_new_package_version(package_id, session)
            SubmitEmailQueueService.queue_package_email(
                new_package.id,
                SUBMISSION_WITHDRAWN_CONFIRMATION_EMAIL_TEMPLATE,
                session=session,
                package=new_package
            )
            session.flush()
            return package

    @classmethod
    def _validate_package_for_withdrawal(cls, package):
        """Validate that a package can be withdrawn."""
        if not package:
            raise ResourceNotFoundError("Package not found")

        reason = cls.get_withdraw_blocker(package)
        if reason:
            raise BadRequestError(reason)

    @classmethod
    def can_withdraw(cls, package):
        """Return True when the package can be withdrawn (same rules as the withdraw endpoint)."""
        return cls.get_withdraw_blocker(package) is None

    @classmethod
    def get_withdraw_blocker(cls, package):
        """Return why a package cannot be withdrawn, or None when it can.

        Single source of truth for the withdraw endpoint validation and the ``can_withdraw``
        flag the proponent UI uses to enable the Withdraw button.
        """
        package_type = getattr(package, "type", None)
        if not package_type or not package_type.versioning_enabled:
            return "Cannot withdraw a package that does not have versioning enabled"

        if not getattr(package, "submitted_on", None):
            return "Cannot withdraw a package that has not been submitted"

        # Check if package is in a withdrawable status
        # Proponents see SUBMITTED for: SUBMITTED, INTERNAL_VERIFICATION, VERIFIED,
        # READY_FOR_ACKNOWLEDGEMENT
        # Proponents see ACKNOWLEDGED for: ACKNOWLEDGED, READY_FOR_APPROVAL
        withdrawable_statuses = [
            PackageStatus.SUBMITTED,
            PackageStatus.INTERNAL_VERIFICATION,
            PackageStatus.VERIFIED,
            PackageStatus.READY_FOR_ACKNOWLEDGEMENT,
            PackageStatus.ACKNOWLEDGED,
            PackageStatus.READY_FOR_APPROVAL
        ]

        terminal_reasons = (
            (PackageStatus.APPROVED, "Cannot withdraw an approved package"),
            (PackageStatus.NOT_APPROVED, "Cannot withdraw a package that has not been approved"),
            (PackageStatus.NOT_ACCEPTED, "Cannot withdraw a package that has not been accepted"),
            (PackageStatus.ACCEPTED, "Cannot withdraw an accepted package"),
            (PackageStatus.WITHDRAWN, "Package has already been withdrawn"),
        )
        for terminal_status, reason in terminal_reasons:
            if terminal_status in package.status:
                return reason

        if not any(status in package.status for status in withdrawable_statuses):
            return "Package can only be withdrawn when it is in Submitted or Acknowledged status"

        return None

    @classmethod
    def delete_package(cls, package_id):
        """Soft delete an unsubmitted Type A package for a user who can start submissions in its project.

        The package and its documents stay in the database; the package is hidden from every read path.
        Only Regulated Party users can delete: the project permission check lets every staff user through.
        """
        cls._validate_account_user()
        package = PackageModel.find_by_id(package_id)
        if not package or package.is_deleted:
            raise ResourceNotFoundError("Package not found")
        authorization.check_has_permissions_on_project(
            permissions=[ProponentPermissionsEnum.CREATE_PACKAGE.value],
            account_project_ids=[package.account_project_id]
        )
        package.ensure_not_archived()
        reason = cls.get_delete_blocker(package)
        if reason:
            raise BadRequestError(reason)

        with session_scope() as session:
            package.is_deleted = True
            session.add(package)
            cls._log_activity_submission(package, ActivityActionType.DELETED.value, session)
            current_app.logger.info(f"Package {package_id} deleted")

    @classmethod
    def can_delete(cls, package):
        """Return True when the package can be deleted (same rules as the delete endpoint)."""
        return cls.get_delete_blocker(package) is None

    @staticmethod
    def get_delete_blocker(package):
        """Return why a package cannot be deleted, or None when it can.

        Every Type A package can be deleted until it is submitted, except report packages, which have
        their own screen and are created empty by the report sync. Single source of truth for the delete
        endpoint validation and the ``can_delete`` flag the proponent UI uses to show the Delete button.
        """
        package_type = package.type
        if package_type.approval_type != PackageApprovalType.A:
            return "Only Type A packages can be deleted"
        if package_type.name in REPORT_RELATED_TYPES or package.project_report_id is not None:
            return "Report packages cannot be deleted"
        if package.submitted_on:
            return "Cannot delete a package that has been submitted"
        if package.is_deleted:
            return "Package has already been deleted"
        return None

    @classmethod
    def start_review(cls, package_id, _session=None):
        """Start the review process for the package."""
        package = cls._get_and_validate_package_for_starting_review(package_id)

        if _session is None:
            with session_scope() as session:
                cls.start_review_process(package, package_id, session)
        else:
            cls.start_review_process(package, package_id, _session)

        return package

    @classmethod
    def start_review_process(cls, package, package_id, session):
        """Common logic for starting the review process."""
        review_item = cls._get_review_item(package)
        if not review_item:
            current_app.logger.info(f"Review form not found in package {package_id}")
            raise BadRequestError("Review form not found in package")
        if review_item.status != ItemStatus.SUBMITTED:
            current_app.logger.info(f"Review form in package {package_id} is not submitted")
            return
        item_data = {
            'status': ItemStatus.UNDER_REVIEW.value,
            'review_start_date': datetime.now(UTC).isoformat()
        }
        cls._update_review_item(review_item, item_data, session)
        cls._update_package_status(package_id, session, package)
        new_metadata = {
            PackageMetadataFields.REVIEW_START_DATE.value: item_data.get('review_start_date')
        }
        cls._update_package_metadata(session, package_id, new_metadata)
        cls._log_activity_start_review(package, session)

    @staticmethod
    def _get_review_item(package):
        """Get the review item from the package."""
        if package.type.name == PackageTypeEnum.IEM.value:
            return next((item for item in package.items
                         if item.type.name == SubmissionItemType.IEM.value), None)
        if package.type.name == PackageTypeEnum.MANAGEMENT_PLAN.value:
            return next((item for item in package.items
                         if item.type.name == SubmissionItemType.MANAGEMENT_PLAN_FORM.value), None)
        raise BadRequestError("Unsupported package type")

    @staticmethod
    def _log_activity_start_review(package, session):
        """Log activity for starting management plan review."""
        review_action_map = {
            PackageTypeEnum.IEM.value: ActivityActionType.START_IEM_REVIEW.value,
            PackageTypeEnum.MANAGEMENT_PLAN.value: ActivityActionType.START_MP_REVIEW.value
        }
        action = review_action_map.get(package.type.name)
        if not action:
            raise BadRequestError("Unsupported package type for review")
        ActivityLogService.log_activity(
            entity_id=package.version.original_package_id if package.version else package.id,
            action=action,
            entity_version=package.version.version if package.version else 1,
            session=session
        )

    @classmethod
    def start_cr_check(cls, package_id):
        """Start the consultation check process for the package."""
        package = cls._get_and_validate_package_for_starting_review(package_id)
        item_data = {
            'status': ItemStatus.UNDER_CONSULTATION_CHECK.value,
            'review_start_date': datetime.now(UTC).isoformat()
        }
        with session_scope() as session:
            cls._update_cr_status(
                package.items, item_data, session)
            cls._update_package_status(package_id, session, package)
            new_metadata = {
                PackageMetadataFields.CONSULTATION_CHECK_START_DATE.value: item_data.get('review_start_date')
            }
            cls._update_package_metadata(session, package_id, new_metadata)
            cls._log_activity_start_consultation_check(package, session)
            session.flush()
            session.commit()
            return package

    @staticmethod
    def _log_activity_start_consultation_check(package, session):
        """Log activity for starting consultation check."""
        ActivityLogService.log_activity(
            entity_id=package.version.original_package_id if package.version else package.id,
            action=ActivityActionType.START_CONSULTATION_CHECK.value,
            entity_version=package.version.version if package.version else 1,
            session=session
        )

    @staticmethod
    def _unsupported_status(*args, **kwargs):
        """Handle unsupported status."""
        raise BadRequestError("Status is not supported.")

    @staticmethod
    def _create_email_queue_record(package, session):
        """Create email queue records for proponent and staff."""
        current_app.logger.info(f"Creating email queue records for package {package.id}")
        SubmitEmailQueueService.queue_package_submission_emails(package, session=session)
        current_app.logger.info(f"Email queue records created for package {package.id}")

    @classmethod
    def _get_state_updater(cls, status) -> callable:
        """Retrieve the appropriate state updater function based on status."""
        state_updaters = defaultdict(
            lambda: cls._unsupported_status,
            {
                PackageStatus.SUBMITTED.value: cls.submit_package,
                PackageStatus.UNDER_REVIEW.value: cls.start_review,
                PackageStatus.UNDER_CONSULTATION_CHECK.value: cls.start_cr_check,
                PackageStatus.ACKNOWLEDGED.value: cls.acknowledge_package,
                PackageStatus.PROVIDED.value: cls._mark_as_provided,
                PackageStatus.APPROVED.value: cls.approve_package,
            }
        )
        return state_updaters[status]

    @classmethod
    def update_package_state(cls, package_id, request_data):
        """Update the state of the package based on the provided status."""
        status = request_data.get("status")
        if status == PackageStatus.APPROVED.value:
            return cls.approve_package(package_id, decision_date=request_data.get("decision_date"))
        if status == PackageStatus.ACCEPTED.value:
            return cls.accept_package(package_id, decision_date=request_data.get("decision_date"))
        state_updater = cls._get_state_updater(status)
        return state_updater(package_id)

    @classmethod
    def create_update_request(cls, package_id, request_data):
        """Create an update request for the package."""
        package = cls._get_and_validate_package_for_update_request(package_id)

        # Validate GIS role if update request is for GIS documents
        cls._validate_gis_role_for_update_request(package, request_data)

        cls._create_update_request(package, request_data)
        cls._log_activity_update_request(package)
        cls._update_request_creation_email_queue(package.id)
        return package

    @classmethod
    def _create_update_request(cls, package, request_data):
        """Create an update request for the package."""
        update_request = UpdateRequestModel(
            submission_package_id=package.id,
            submission_item_types=request_data.get("submission_item_types"),
            reason=request_data.get("reason"),
            created_by=TokenInfo.get_username()
        )
        update_request.save()
        return update_request

    @classmethod
    def _update_request_creation_email_queue(cls, package_id):
        """Create an email queue record for an update request."""
        SubmitEmailQueueService.queue_package_email(
            package_id,
            MANAGEMENT_PLAN_UPDATE_REQUEST_CREATED_EMAIL_TEMPLATE,
        )

    @staticmethod
    def _log_activity_update_request(package):
        """Log activity for update request creation."""
        ActivityLogService.log_activity(
            entity_id=package.version.original_package_id if package.version else package.id,
            action=ActivityActionType.UPDATE_REQUESTED.value,
            entity_version=package.version.version if package.version else 1,
        )

    @classmethod
    def _get_and_validate_package_for_update_request(cls, package_id):
        """Validate package status for update request."""
        package = cls.get_package_by_id(package_id)
        if not package:
            raise ResourceNotFoundError("Package not found")
        package.ensure_not_archived()
        if not package.submitted_on:
            raise BadRequestError(
                "Cannot create an update request for a package that has not been submitted")
        if PackageStatus.APPROVED in package.status:
            raise BadRequestError(
                "Cannot create an update request for a package that has been approved")
        if PackageStatus.ACCEPTED in package.status:
            raise BadRequestError(
                "Cannot create an update request for a package that has been accepted")
        if PackageStatus.REJECTED in package.status:
            raise BadRequestError(
                "Cannot create an update request for a package that has been rejected")
        if PackageStatus.NOT_APPROVED in package.status:
            raise BadRequestError(
                "Cannot create an update request for a package that has not been approved")
        package.ensure_not_withdrawn()
        if PackageStatus.NOT_ACCEPTED in package.status:
            raise BadRequestError(
                "Cannot create an update request for a package that has not been accepted")
        # Acknowledgement is final for types A and B: the package is locked and cannot be reopened.
        if PackageStatus.ACKNOWLEDGED in package.status and package.type.locks_on_acknowledgement:
            raise BadRequestError(
                "Cannot create an update request for a package that has been acknowledged")
        return package

    @classmethod
    def _get_and_validate_package_for_starting_review(cls, package_id):
        """Validate package status for update request."""
        package = cls.get_package_by_id(package_id)
        if not package:
            raise ResourceNotFoundError("Package not found")
        package.ensure_not_archived()
        package.ensure_not_withdrawn()
        if package.is_provided_plan:
            raise BadRequestError("Provided submissions do not require a review")
        if package.completed_on:
            raise BadRequestError(
                "Cannot create a review for a package that has been completed")
        if PackageStatus.REJECTED in package.status:
            raise BadRequestError(
                "Cannot create a review for a package that has been rejected")
        return package

    @classmethod
    def _validate_gis_role_for_update_request(cls, package, request_data):
        """Validate GIS role if update request is for GIS documents."""
        submission_item_types = request_data.get("submission_item_types", [])

        # Check if any of the submission items contain GIS documents
        is_gis_update_request = cls._is_gis_update_request(package, submission_item_types)

        if is_gis_update_request:
            # GIS documents need gis_extended_edit, full_access, or gis_default on an assigned work
            if not authorization.has_gis_access(package):
                raise BadRequestError("GIS role required for GIS document update requests")

    @classmethod
    def _is_gis_update_request(cls, package, submission_item_types):
        """Check if update request is for GIS documents.

        GIS documents are identified by item type name 'Geospatial Information'.
        """
        # Get all items for the specified item types
        for item in package.items:
            if item.type_id in submission_item_types:
                # Check if this item type is Geospatial Information
                if item.type and item.type.name == GIS_ITEM_TYPE_NAME:
                    return True
        return False

    @classmethod
    def _validate_gis_role_for_existing_update_request(cls, package, update_request):
        """Validate GIS role for existing update request (accept/withdraw operations)."""
        # Check if the update request is for GIS documents
        is_gis_update_request = cls._is_gis_update_request(package, update_request.submission_item_types)

        if is_gis_update_request:
            # GIS documents need gis_extended_edit, full_access, or gis_default on an assigned work
            if not authorization.has_gis_access(package):
                raise BadRequestError("GIS role required for GIS document update requests")

    @classmethod
    def create_update_request_note(cls, package_id, update_request_id, request_data):
        """Create a note for an update request."""
        authorization.has_access_to_package(package_id)
        package = cls.get_package_by_id(package_id)
        if package:
            package.ensure_not_withdrawn()
        update_request = UpdateRequestModel.find_by_id(update_request_id)
        cls._validate_create_update_request_note(package_id, update_request)
        auth_guid = TokenInfo.get_username()
        update_request.note = request_data.get("note")
        update_request.note_updated_by = auth_guid
        update_request.note_updated_at = datetime.now(UTC)
        update_request.save()
        return cls.get_package_by_id(package_id)

    @classmethod
    def update_update_request_note(cls, package_id, update_request_id, request_data):
        """Update an existing note for an update request."""
        authorization.has_access_to_package(package_id)
        package = cls.get_package_by_id(package_id)
        if package:
            package.ensure_not_withdrawn()
        update_request = UpdateRequestModel.find_by_id(update_request_id)
        cls._validate_update_update_request_note(package_id, update_request)
        auth_guid = TokenInfo.get_username()
        update_request.note = request_data.get("note")
        update_request.note_updated_by = auth_guid
        update_request.note_updated_at = datetime.now(UTC)
        update_request.save()
        return cls.get_package_by_id(package_id)

    @classmethod
    def _validate_account_user(cls):
        """Validate the account user."""
        auth_guid = TokenInfo.get_username()
        user = User.get_by_guid(auth_guid)
        if not user or not user.type == UserType.PROPONENT:
            raise BadRequestError("User is not an account user")

    @classmethod
    def _validate_create_update_request_note(cls, package_id, update_request):
        """Validate the creation of an update request note."""
        if not update_request:
            raise ResourceNotFoundError("Update request not found")
        if update_request.submission_package_id != package_id:
            raise BadRequestError("Update request does not belong to the specified package")
        if update_request.note:
            raise BadRequestError("Note already exists for the update request")
        if not update_request.active:
            raise BadRequestError("Update request is not active")

    @classmethod
    def _validate_no_empty_submissions(cls, package):
        """Validate that there are no empty submissions when resubmitting an acknowledged package."""
        empty_submissions = []

        for item in package.items:
            for submission in item.submissions:
                # Check if submission is empty (no document and no form)
                if not submission.submitted_document_id and not submission.submitted_form_id:
                    empty_submissions.append({
                        'item_type': item.type.name,
                        'submission_id': submission.id
                    })

        if empty_submissions:
            item_types = ', '.join(set(s['item_type'] for s in empty_submissions))
            raise BadRequestError(
                f"Cannot resubmit an acknowledged package with empty submissions. "
                f"Please add documents or forms to the following sections: {item_types}"
            )

    @classmethod
    def _validate_update_update_request_note(cls, package_id, update_request):
        """Validate the update of an update request note."""
        if not update_request:
            raise ResourceNotFoundError("Update request not found")
        if update_request.submission_package_id != package_id:
            raise BadRequestError("Update request does not belong to the specified package")
        if not update_request.note:
            raise BadRequestError("No note exists to update")
        if not update_request.active:
            raise BadRequestError("Update request is not active")
        if update_request.status != UpdateRequestStatus.OPEN.value:
            raise BadRequestError("Cannot edit note after package resubmission")
        cls._validate_account_user()
