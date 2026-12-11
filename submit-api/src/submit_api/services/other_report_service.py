"""File the documents from one Entity upload together."""
from datetime import UTC, datetime
from pathlib import PurePosixPath

from marshmallow import Schema, fields, validate

from submit_api.auth import jwt
from submit_api.enums.role import RoleEnum
from submit_api.exceptions import BadRequestError, PermissionDeniedError
from submit_api.models.account_project import AccountProject
from submit_api.models.db import session_scope
from submit_api.models.package import Package
from submit_api.models.report_submission_group import ReportSubmissionGroup
from submit_api.models.submission import SubmissionStatus
from submit_api.models.user import User, UserType
from submit_api.services.condition_api_client import ConditionApiClient
from submit_api.services.package_service import PackageService
from submit_api.services.submission.submission_creator_factory import DocumentSubmissionCreator
from submit_api.utils.constants import BC_TIMEZONE
from submit_api.utils.roles import EpicSubmitRole
from submit_api.utils.token_info import TokenInfo


FREQUENCIES = ("As Needed", "One Time", "Annually", "Semi-Annually", "Quarterly", "Monthly", "Weekly")


class FilingDocumentSchema(Schema):
    """Object-storage reference returned after the upload."""

    name = fields.String(required=True, validate=validate.Length(min=1, max=255))
    url = fields.String(required=True, validate=validate.Length(min=1))


class OtherReportSchema(Schema):
    """Fields supplied once for the main report and all supporting documents."""

    request_id = fields.UUID(required=True)
    report_name = fields.String(required=True, validate=validate.Length(min=1))
    condition_reference = fields.String(required=True, validate=validate.Length(min=1))
    phase = fields.String(required=True)
    frequency = fields.String(allow_none=True, load_default=None, validate=validate.OneOf(FREQUENCIES))
    primary = fields.List(fields.Nested(FilingDocumentSchema), required=True, validate=validate.Length(min=1))
    supporting = fields.List(fields.Nested(FilingDocumentSchema), load_default=list)


def can_view_other_reports(user, project):
    """The project card and the collection endpoint use the same visibility rule."""
    if not user or not project or not project.is_post_decision:
        return False
    if user.type == UserType.STAFF:
        return jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value]) or bool(
            user.staff_user and jwt.contains_role([EpicSubmitRole.MP_VIEW.value])
        )
    roles = {RoleEnum.ACCOUNT_PRIMARY_ADMIN.value, RoleEnum.PROJECT_ADMIN.value, RoleEnum.SUBMISSION_ADMIN.value}
    return bool(user.account_user and any(
        role.account_project_id == project.id and role.role.role_name in roles for role in user.account_user.roles
    ))


def _require_access(project_id, *, upload=False):
    user = User.get_by_guid(TokenInfo.get_username())
    project = AccountProject.find_by_id(project_id)
    if not can_view_other_reports(user, project) or (upload and user.type != UserType.PROPONENT):
        raise PermissionDeniedError("Other Reports access is required on this post-decision project.")


def get_other_reports(project_id):
    """An authorized read on an empty project never creates a package."""
    _require_access(project_id)
    return Package.query.filter_by(account_project_id=project_id, is_other_reports=True).one_or_none()


def file_other_report(project_id, data):
    """Publish the filing and, on first upload, its package in one transaction."""
    _require_access(project_id, upload=True)
    username = TokenInfo.get_username()
    filings = ReportSubmissionGroup.query.join(Package).filter(
        Package.account_project_id == project_id, Package.is_other_reports.is_(True),
        ReportSubmissionGroup.request_id == str(data["request_id"]),
    )
    existing = filings.first()
    if existing:
        return existing.id
    if not data["condition_reference"].strip() or not data["report_name"].strip():
        raise BadRequestError("A condition number and report name are required.")
    if data["phase"] not in ConditionApiClient.get_report_phases():
        raise BadRequestError("Select a current report phase.")

    with session_scope() as session:
        # The account-project row exists even when two users are both filing for the first time.
        session.query(AccountProject.id).filter_by(id=project_id).with_for_update().one()
        existing = filings.first()
        if existing:
            return existing.id

        package = session.query(Package).filter_by(account_project_id=project_id, is_other_reports=True).one_or_none()
        if package is None:
            package = PackageService.create_report_package(session, project_id)
        package.ensure_not_archived()
        # Project searches use the package timestamp. The filing displays its BC calendar date.
        submitted_at = datetime.now(UTC)
        package.submitted_on = submitted_at.replace(tzinfo=None)
        group = ReportSubmissionGroup(
            package_id=package.id, submitted_by=username, request_id=str(data["request_id"]),
            submitted_on=submitted_at.astimezone(BC_TIMEZONE).date(), phase=data["phase"],
            frequency=data["frequency"], report_name=data["report_name"].strip(),
            condition_reference=data["condition_reference"].strip(),
        )
        session.add(group)
        session.flush()
        _attach_documents(session, package, group, data)
        return group.id


def _attach_documents(session, package, group, data):
    """Use the standard document creator and attach every file to the same filing."""
    for section, folder, order in (("primary", "reports", 0), ("supporting", "report_supporting_documents", 1)):
        for document in data[section]:
            extension = PurePosixPath(document["name"]).suffix.lower()
            accepted = {".pdf"} if section == "primary" else {".pdf", ".doc", ".docx", ".xls", ".xlsx"}
            if extension not in accepted:
                raise BadRequestError("Invalid file type.")
            key = PurePosixPath(document["url"])
            folder_key = f"submissions/other-reports/{package.account_project_id}/{folder}"
            if ".." in key.parts or not key.is_relative_to(folder_key):
                raise BadRequestError("Invalid report file location.")
            submission = DocumentSubmissionCreator().create(package.items[0].id, {
                **document, "folder": folder, "sort_order": order,
            }, session)
            submission.report_group_id = group.id
            submission.status = SubmissionStatus.SUBMITTED
