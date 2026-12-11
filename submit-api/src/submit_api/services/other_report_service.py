"""File the documents from one Entity upload together."""
from datetime import UTC, datetime
from pathlib import PurePosixPath

from marshmallow import Schema, fields, validate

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


def _get_filing_package(package_id, username):
    """Require an Entity upload role on the package’s post-decision project."""
    user = User.get_by_guid(username)
    if not user or user.type != UserType.PROPONENT or not user.account_user:
        raise PermissionDeniedError("Only Entity users can submit this form.")
    package = PackageService.get_package_by_id(package_id)
    if not package or not package.is_other_reports:
        raise BadRequestError("Select the project's Other Reports package.")
    roles = {RoleEnum.ACCOUNT_PRIMARY_ADMIN.value, RoleEnum.PROJECT_ADMIN.value, RoleEnum.SUBMISSION_ADMIN.value}
    if not any(r.account_project_id == package.account_project_id and r.role.role_name in roles
               for r in user.account_user.roles):
        raise PermissionDeniedError("Report upload access is required on this project.")
    package.ensure_not_archived()
    account_project = AccountProject.find_by_id(package.account_project_id)
    if not account_project.is_post_decision:
        raise BadRequestError("Reports are available only for post-decision projects.")
    return package


def file_other_report(package_id, data):
    """Publish the filing only once all its document rows can be saved together."""
    username = TokenInfo.get_username()
    package = _get_filing_package(package_id, username)
    filings = ReportSubmissionGroup.query.filter_by(package_id=package_id, request_id=str(data["request_id"]))
    existing = filings.first()
    if existing:
        return existing.id
    if not data["condition_reference"].strip() or not data["report_name"].strip():
        raise BadRequestError("A condition number and report name are required.")
    if data["phase"] not in ConditionApiClient.get_report_phases():
        raise BadRequestError("Select a current report phase.")

    with session_scope() as session:
        # Serialize submissions to this collection so retrying a successful POST returns the same filing.
        session.query(Package.id).filter_by(id=package.id).with_for_update().one()
        existing = filings.first()
        if existing:
            return existing.id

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
            if ".." in key.parts or not key.is_relative_to(f"submissions/other-reports/{package.id}/{folder}"):
                raise BadRequestError("Invalid report file location.")
            submission = DocumentSubmissionCreator().create(package.items[0].id, {
                **document, "folder": folder, "sort_order": order,
            }, session)
            submission.report_group_id = group.id
            submission.status = SubmissionStatus.SUBMITTED
