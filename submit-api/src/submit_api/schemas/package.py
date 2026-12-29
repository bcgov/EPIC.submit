"""Package model class.

Manages the package
"""

from marshmallow import EXCLUDE, Schema, fields, post_dump, validate

from submit_api.models.package import PackageStatus
from submit_api.models.submission import SubmissionType, effective_submission_date
from submit_api.models.submission_review import SubmissionReviewStatus
from submit_api.models.update_request import UpdateRequestType
from submit_api.schemas.item import ItemSchema, StaffItemSchema
from submit_api.schemas.package_type import PackageTypeSchema
from submit_api.schemas.project_report import ProjectReportSchema
from submit_api.schemas.account_project_work import AccountProjectWorkSchema
from submit_api.services.user_service import UserService
from submit_api.utils.constants import BC_TIMEZONE
from submit_api.utils.token_info import TokenInfo
from submit_api.schemas.internal_staff_document import InternalStaffDocumentSchema


class PackageVersionSchema(Schema):
    """Schema for serializing individual package versions."""

    id = fields.Int(data_key="id")
    package_id = fields.Method('get_package_id')
    original_package_id = fields.Int(data_key="original_package_id")
    version = fields.Int(data_key="version")
    is_approved = fields.Method('get_is_approved')
    is_enforceable = fields.Method('get_is_enforceable')

    @staticmethod
    def get_package_id(obj):
        """Get package id."""
        return obj.package.id if obj.package else None

    @staticmethod
    def get_is_approved(obj):
        """Get if package is approved."""
        return obj.package.completed_on is not None

    @staticmethod
    def get_is_enforceable(obj):
        """Get if package is enforceable."""
        return obj.package.enforceable


class CreatePackageVersionSchema(Schema):
    """Create package version schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(data_key="id")
    version = fields.Int(data_key="version")
    original_package_id = fields.Int(data_key="original_package_id")
    package_id = fields.Int(data_key="package_id")


class PostPackageRequestSchema(Schema):
    """package schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    name = fields.Str(data_key="name")
    description = fields.Str(data_key="description", required=False)
    metadata = fields.Dict(data_key="metadata")
    type = fields.Str(data_key="type")
    phase_id = fields.Int(
        data_key="phase_id", required=False, allow_none=True,
        metadata={"description": "Phase to create the package in; it must be one of the package type's phases"}
    )
    account_project_work_id = fields.Int(data_key="account_project_work_id", required=False, allow_none=True)


class PostPackageState(Schema):
    """package schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    status = fields.Str(data_key="status")
    decision_date = fields.DateTime(data_key="decision_date", required=False, allow_none=True)


class RefusePackageSchema(Schema):
    """refuse package schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    decision_date = fields.DateTime(dataKey="decision_date")
    reason = fields.Str(data_key="reason")


class CreateUpdateRequestSchema(Schema):
    """create update request schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    submission_item_types = fields.List(fields.Int(), data_key="submission_item_types",
                                        required=True, validate=validate.Length(min=1))
    reason = fields.Str(data_key="reason", required=True,
                        validate=validate.Length(min=1))


class AcceptUpdateRequestSchema(Schema):
    """Accept update request schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    verify_documents = fields.Bool(data_key="verify_documents", load_default=False)


class CreateUpdateRequestNoteSchema(Schema):
    """create update request note schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    note = fields.Str(data_key="note", validate=validate.Length(max=500))


class PackageUpdateRequestSchema(Schema):
    """package update request schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(data_key="id")
    submission_package_id = fields.Int(data_key="submission_package_id")
    submission_item_types = fields.List(
        fields.Int(), data_key="submission_item_types")
    active = fields.Bool(data_key="active")
    reason = fields.Str(data_key="reason")
    created_date = fields.DateTime(data_key="created_date")
    created_by = fields.Method('get_created_by')
    type = fields.Enum(data_key="type", enum=UpdateRequestType)
    note = fields.Str(data_key="note")
    note_updated_by = fields.Method('get_note_updated_by')
    note_updated_at = fields.DateTime(data_key="note_updated_at")
    status = fields.Str(data_key="status")

    def get_created_by(self, obj):
        """Get created by user."""
        return obj.created_by_user.staff_user.full_name \
            if obj.created_by_user and obj.created_by_user.staff_user else None

    def get_note_updated_by(self, obj):
        """Get note updated by user (proponent)."""
        if obj.note_updated_by_user and obj.note_updated_by_user.account_user:
            return obj.note_updated_by_user.account_user.full_name
        return None


class ReportGroupSchema(Schema):
    """Metadata shared by the documents filed together."""

    id = fields.Int()
    report_name = fields.Str()
    condition_reference = fields.Str()
    phase = fields.Str()
    frequency = fields.Str(allow_none=True)
    submitted_on = fields.Date()


class PackageSchema(Schema):
    """package schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(data_key="id")
    account_project_id = fields.Int(data_key="account_project_id")
    name = fields.Str(data_key="name")
    description = fields.Str(data_key="description")
    type = fields.Nested(PackageTypeSchema, data_key="type")
    type_id = fields.Int(data_key="type_id")
    status = fields.List(fields.Enum(enum=PackageStatus), data_key="status", metadata={"enum": PackageStatus})
    submitted_on = fields.DateTime(data_key="submitted_on")
    submitted_by = fields.Method('get_submitted_by')
    completed_on = fields.DateTime(data_key="completed_on")
    archived_on = fields.DateTime(data_key="archived_on", allow_none=True)
    enforceable = fields.Bool(data_key="enforceable", allow_none=False)
    meta = fields.Method('get_meta')
    items = fields.Nested(ItemSchema, data_key="items", many=True)
    update_requests = fields.Nested(
        PackageUpdateRequestSchema, data_key="update_requests", many=True)
    all_update_requests = fields.Method('get_all_update_requests')
    version = fields.Nested(PackageVersionSchema,
                            data_key="version", exclude=["package_id"])
    account_project_work = fields.Nested(
        AccountProjectWorkSchema, data_key="account_project_work", allow_none=True)
    account_project_work_id = fields.Int(data_key="account_project_work_id")
    project_report = fields.Nested(
        ProjectReportSchema, data_key="project_report", allow_none=True)
    is_other_reports = fields.Bool()
    report_groups = fields.Method("get_report_groups")
    project_report_id = fields.Int(data_key="project_report_id", allow_none=True)
    last_submitted_on = fields.Method('get_last_submitted_on', data_key="last_submitted_on")
    can_withdraw = fields.Method('get_can_withdraw', data_key="can_withdraw")
    can_delete = fields.Method('get_can_delete', data_key="can_delete")

    def get_report_groups(self, obj):
        """Read group metadata only for the Other Reports detail page."""
        return ReportGroupSchema(many=True).dump(obj.report_groups) if obj.is_other_reports else []

    def get_can_withdraw(self, obj):
        """Return whether the package can be withdrawn, using the withdraw endpoint's own rules."""
        # Lazy import to avoid circular dependency
        from submit_api.services.package_service import PackageService  # pylint: disable=import-outside-toplevel
        return PackageService.can_withdraw(obj)

    def get_can_delete(self, obj):
        """Return whether the package can be deleted, using the delete endpoint's own rules."""
        # Lazy import to avoid circular dependency
        from submit_api.services.package_service import PackageService  # pylint: disable=import-outside-toplevel
        return PackageService.can_delete(obj)

    def get_submitted_by(self, obj):
        """Get submitted by."""
        submitted_by = obj.submitted_by_user.account_user.full_name \
            if obj.submitted_by_user and obj.submitted_by_user.account_user else None
        return submitted_by

    def get_last_submitted_on(self, obj):
        """Return the most recent document submission date (YYYY-MM-DD) or None.

        Collects every document submission across the package's items, sorts
        them by submission date descending, and returns the first one's date.
        Read from the ORM object so an emptied ``items`` output does not matter.
        """
        document_dates = [
            effective_submission_date(submission, upload_timezone=BC_TIMEZONE)
            for item in (obj.items or [])
            for submission in (item.submissions or [])
            if submission.type == SubmissionType.DOCUMENT and submission.created_date
        ]
        document_dates = [d for d in document_dates if d]
        if not document_dates:
            return None
        return max(document_dates).strftime("%Y-%m-%d")

    def get_meta(self, obj):
        """Get meta."""
        return obj.meta.json if obj.meta else None

    def get_all_update_requests(self, obj):
        """Get all update requests (active and inactive)."""
        return PackageUpdateRequestSchema(many=True).dump(obj.all_update_requests)

    @post_dump(pass_original=True)
    def map_status(self, data, original_data, **_kwargs):
        """Map status."""
        # Check if status was pre-calculated by the service layer
        # This is set by ProjectQueries for optimized queries
        calculated_status = getattr(original_data, '_calculated_status', None)
        if calculated_status is not None:
            data['status'] = calculated_status
            return data

        # Fallback: Use service method to calculate statuses
        # This ensures consistency across all endpoints
        auth_guid = TokenInfo.get_username()
        if not auth_guid:
            data['status'] = []
            return data

        user = UserService.get_by_auth_guid(auth_guid)
        user_type = user.type if user else None

        if original_data and user_type:
            # Lazy import to avoid circular dependency
            from submit_api.services.package_service import PackageService  # pylint: disable=import-outside-toplevel
            # Call the service method with the original package object
            data['status'] = PackageService.calculate_package_statuses(original_data, user_type)
        else:
            data['status'] = []

        return data


class StaffPackageSchema(PackageSchema):
    """staff package schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    items = fields.Nested(StaffItemSchema, data_key="items", many=True)
    internal_staff_documents = fields.Nested(InternalStaffDocumentSchema,
                                             data_key="internal_staff_documents",
                                             many=True)
    review_status = fields.Method('get_review_status')
    staff_work_role = fields.Method('get_staff_work_role', data_key="staff_work_role")
    has_work_assignment = fields.Method('get_has_work_assignment', data_key="has_work_assignment")
    update_requests = fields.Nested(
        PackageUpdateRequestSchema, data_key="update_requests", many=True, attribute="all_update_requests")

    def get_staff_work_role(self, package):
        """Return the current user's role (TEAM_LEAD or TEAM_MEMBER) on the package's work, or None."""
        # Lazy import to avoid circular dependency
        from submit_api.services.authorization import get_staff_work_role  # pylint: disable=import-outside-toplevel
        return get_staff_work_role(package.account_project_work_id)

    def get_has_work_assignment(self, package):
        """Return True if the current user has an active assignment on the package's work."""
        # Lazy import to avoid circular dependency
        from submit_api.services.authorization import has_work_assignment  # pylint: disable=import-outside-toplevel
        return has_work_assignment(package.account_project_work_id)

    def get_review_status(self, package):
        """Add review status."""
        reviews = [item.review for item in package.items if item.review]
        pending_manager_review = any(review.status == SubmissionReviewStatus.PENDING_MANAGER_REVIEW
                                     for review in reviews)
        if pending_manager_review:
            return SubmissionReviewStatus.PENDING_MANAGER_REVIEW.value
        return None


class AccountPackageSchema(Schema):
    """Account project schema with embedded package details."""

    class PackageDetailsSchema(Schema):
        """Schema representing a single package."""

        id = fields.Int(data_key="id")
        name = fields.Str(data_key="name")
        original_package_id = fields.Int(data_key="original_package_id")

    project_id = fields.Int(data_key="project_id")
    account_packages = fields.List(fields.Nested(
        PackageDetailsSchema), data_key="packages")
