"""File and move unlisted reports and their supporting documents together."""
from datetime import UTC, datetime, time
from pathlib import PurePosixPath

from marshmallow import Schema, fields, validate

from submit_api.enums.activity_type import ActivityActionType
from submit_api.exceptions import BadRequestError, PermissionDeniedError, ResourceExistsError, ResourceNotFoundError
from submit_api.models.account_project import AccountProject
from submit_api.models.db import session_scope
from submit_api.models.package import Package
from submit_api.models.report_submission_group import ReportSubmissionGroup
from submit_api.models.queries.package import PackageSubmissionQueries
from submit_api.models.submission import Submission, SubmissionStatus
from submit_api.models.user import User, UserType
from submit_api.services.activity_log_service import ActivityLogService
from submit_api.services.authorization import can_view_other_reports
from submit_api.services.condition_api_client import ConditionApiClient
from submit_api.services.package_access_control import PackageAccessControl
from submit_api.services.package_service import PackageService
from submit_api.services.submission.submission_creator_factory import DocumentSubmissionCreator
from submit_api.utils.constants import BC_TIMEZONE
from submit_api.utils.token_info import TokenInfo


SECTIONS = (("primary", "reports", 0), ("supporting", "report_supporting_documents", 1))
FREQUENCIES = ("As Needed", "One Time", "Annually", "Semi-Annually", "Quarterly", "Monthly", "Weekly")


class FilingDocumentSchema(Schema):
    """Object-storage reference returned after the upload."""

    name = fields.String(required=True, validate=validate.Length(min=1, max=255))
    url = fields.String(required=True, validate=validate.Length(min=1))


class OtherReportSchema(Schema):
    """Fields supplied once for the main report and all supporting documents."""

    received_date = fields.Date()
    request_id = fields.UUID(required=True)
    report_name = fields.String(required=True, validate=validate.Length(min=1))
    condition_reference = fields.String(required=True, validate=validate.Length(min=1))
    phase = fields.String(required=True)
    frequency = fields.String(allow_none=True, load_default=None, validate=validate.OneOf(FREQUENCIES))
    primary = fields.List(fields.Nested(FilingDocumentSchema), required=True, validate=validate.Length(min=1))
    supporting = fields.List(fields.Nested(FilingDocumentSchema), load_default=list)


def _require_access(project_id, *, upload=False):
    user = User.get_by_guid(TokenInfo.get_username())
    project = AccountProject.find_by_id(project_id)
    if not can_view_other_reports(user, project):
        raise PermissionDeniedError("Other Reports access is required on this post-decision project.")

    if upload and user.type == UserType.STAFF and not PackageAccessControl.has_report_eao_upload_role():
        raise PermissionDeniedError("Staff report edit access is required.")
    return user.type == UserType.STAFF


def _received_date(data, staff):
    received = data.get("received_date")
    if staff:
        if not received:
            raise BadRequestError("Please enter the date the EAO received the document.")
        if received > datetime.now(BC_TIMEZONE).date():
            raise BadRequestError("The date received cannot be in the future.")
    elif received:
        raise BadRequestError("Only EAO staff can supply a received date.")
    return received


def _submitted_timestamp(day):
    """Use BC midnight for date-only entries in the UTC package search column."""
    return datetime.combine(day, time.min, BC_TIMEZONE).astimezone(UTC).replace(tzinfo=None)


def get_other_reports(project_id):
    """An authorized read on an empty project never creates a package."""
    _require_access(project_id)
    return Package.query.filter_by(account_project_id=project_id, is_other_reports=True).one_or_none()


def _retry_filing(group, data, username):
    """A retry may reuse a filing only when the metadata and files still match."""
    documents = Submission.query.filter_by(report_group_id=group.id).all()
    files = [doc.submitted_document for doc in documents]
    saved = sorted((file.folder, file.name, file.url) for file in files)
    requested = sorted(
        (folder, file["name"], file["url"]) for section, folder, _ in SECTIONS for file in data[section]
    )
    same_report = (
        group.report_name == data["report_name"].strip()
        and group.condition_reference == data["condition_reference"].strip()
        and group.phase == data["phase"]
        and group.frequency == data["frequency"]
    )
    same_date = all(doc.received_date == data.get("received_date") for doc in documents)
    if group.submitted_by != username or not same_report or not same_date or saved != requested:
        raise ResourceExistsError(
            "This submission was already saved. Open Other Reports & Recurring Submissions "
            "to check it before you submit again.")
    return group.id


def file_other_report(project_id, data):
    """Create the filing and, on first upload, its package in one transaction."""
    received = _received_date(data, _require_access(project_id, upload=True))
    username = TokenInfo.get_username()
    filings = ReportSubmissionGroup.query.join(Package).filter(
        Package.account_project_id == project_id, Package.is_other_reports.is_(True),
        ReportSubmissionGroup.request_id == str(data["request_id"]),
    )
    existing = filings.first()
    if existing:
        return _retry_filing(existing, data, username)
    if not data["condition_reference"].strip() or not data["report_name"].strip():
        raise BadRequestError("A condition number and report name are required.")
    if data["phase"] not in ConditionApiClient.get_report_phases():
        raise BadRequestError("Select a current report phase.")

    with session_scope() as session:
        # The account-project row exists even when two users are both filing for the first time.
        session.query(AccountProject.id).filter_by(id=project_id).with_for_update().one()
        existing = filings.first()
        if existing:
            return _retry_filing(existing, data, username)

        package = session.query(Package).filter_by(account_project_id=project_id, is_other_reports=True).one_or_none()
        if package is None:
            package = PackageService.create_report_package(session, project_id)
        package.ensure_not_archived()
        # Project searches use the package timestamp. The filing displays its BC calendar date.
        submitted_at = datetime.now(UTC)
        timestamp = _submitted_timestamp(received) if received else submitted_at.replace(tzinfo=None)
        if not package.submitted_on or timestamp > package.submitted_on:
            package.submitted_on = timestamp
        group = ReportSubmissionGroup(
            package_id=package.id, submitted_by=username, request_id=str(data["request_id"]),
            submitted_on=received or submitted_at.astimezone(BC_TIMEZONE).date(), phase=data["phase"],
            frequency=data["frequency"], report_name=data["report_name"].strip(),
            condition_reference=data["condition_reference"].strip(),
        )
        session.add(group)
        session.flush()
        _attach_documents(session, package, group, data)
        return group.id


def _attach_documents(session, package, group, data):
    """Use the standard document creator and attach every file to the same filing."""
    if not package.items:
        raise BadRequestError("Submissions can't be saved right now. Please contact the EAO.")
    for section, folder, order in SECTIONS:
        for document in data[section]:
            extension = PurePosixPath(document["name"]).suffix.lower()
            accepted = {".pdf"} if section == "primary" else {".pdf", ".doc", ".docx", ".xls", ".xlsx"}
            key = PurePosixPath(document["url"])
            if extension not in accepted or key.suffix.lower() not in accepted:
                raise BadRequestError("Invalid file type.")
            folder_key = f"submissions/other-reports/{package.account_project_id}/{folder}"
            if ".." in key.parts or not key.is_relative_to(folder_key):
                raise BadRequestError("Invalid report file location.")
            submission = DocumentSubmissionCreator().create(package.items[0].id, {
                **document, "folder": folder, "sort_order": order,
                "received_date": data.get("received_date"), "is_eao_uploaded": bool(data.get("received_date")),
            }, session)
            submission.report_group_id = group.id
            submission.status = SubmissionStatus.SUBMITTED


def move_other_report(project_id, filing_id, destination_id):
    """Move every file together, retaining document identity and review state."""
    if not _require_access(project_id, upload=True):
        raise PermissionDeniedError("Only EAO staff can move a report.")
    with session_scope() as session:
        session.query(AccountProject.id).filter_by(id=project_id).with_for_update().one()
        source = Package.query.filter_by(account_project_id=project_id, is_other_reports=True).one_or_none()
        group = ReportSubmissionGroup.query.filter_by(id=filing_id, package_id=source.id).first() if source else None
        if group is None:
            raise ResourceNotFoundError("This filing is no longer in Other Reports.")
        destination = Package.query.filter_by(id=destination_id, account_project_id=project_id).one_or_none()
        if not destination or not destination.project_report_id or not destination.items:
            raise BadRequestError("Select a report package on this project.")
        destination.ensure_not_archived()
        source.ensure_not_archived()
        count = Submission.query.filter_by(report_group_id=group.id).update(
            {"item_id": destination.items[0].id, "report_group_id": None}, synchronize_session=False)
        timestamp = _submitted_timestamp(group.submitted_on)
        if not destination.submitted_on or timestamp > destination.submitted_on:
            destination.submitted_on = timestamp
        ActivityLogService.log_activity(
            entity_id=destination.id,
            entity_version=destination.version.version if destination.version else 1,
            action=ActivityActionType.OTHER_REPORT_MOVED.value,
            actor_id=TokenInfo.get_username(),
            note=f"{group.report_name[:400]} ({count} documents) moved from Other Reports & Recurring Submissions.",
            session=session,
        )
        session.delete(group)
        session.flush()
        session.expire_all()
        latest = next(iter(source.report_groups), None)
        source.submitted_on = _submitted_timestamp(latest.submitted_on) if latest else None
        PackageSubmissionQueries.update_package_status_from_submissions(destination.id, session, destination)
