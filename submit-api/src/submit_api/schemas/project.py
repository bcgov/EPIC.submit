"""Project schema.

This module defines the schema for the project entity.
"""
from datetime import datetime

from marshmallow import EXCLUDE, Schema, fields, pre_load, validate

from submit_api.exceptions import BadRequestError
from submit_api.enums.package_type import MANAGEMENT_PLAN_RELATED_TYPES
from submit_api.models.submission import is_virus_rejected
from submit_api.schemas.package import PackageSchema, StaffPackageSchema
from submit_api.schemas.proponent import ProponentSchema
from submit_api.schemas.account_project_work import AccountProjectWorkSchema
from submit_api.schemas.track_work import TrackWorkSchema
from submit_api.utils.condition_number import condition_number_key


class ProjectSchema(Schema):
    """project schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(data_key="id")
    name = fields.Str(data_key="name")
    proponent_id = fields.Int(data_key="proponent_id")
    proponent = fields.Nested(ProponentSchema, data_key="proponent", allow_none=True)
    ea_certificate = fields.Str(data_key="ea_certificate")
    epic_guid = fields.Str(data_key="epic_guid")
    has_approved_condition = fields.Boolean(data_key="has_approved_condition")
    works = fields.List(fields.Nested(TrackWorkSchema, data_key="works"))


class AddProjectSchema(Schema):
    """add project schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    project_ids = fields.List(fields.Int(), data_key="project_ids")


def other_reports_summary(package):
    """The latest filing supplies the caption; outstanding documents can belong to older filings."""
    if not package.is_other_reports or not package.report_groups:
        return None
    latest = package.report_groups[0]
    documents = [doc for item in package.items for doc in item.submissions if doc.report_group_id]
    latest_docs = [doc for doc in documents if doc.report_group_id == latest.id]
    if not latest_docs:
        return None
    clean_docs = [doc for doc in latest_docs if not is_virus_rejected(doc)]
    if not clean_docs:
        status = "SUBMITTED"
    elif all(doc.is_eao_uploaded for doc in clean_docs):
        status = "UPLOADED_BY_EAO"
    elif all(doc.status.value == "VERIFIED" for doc in clean_docs):
        status = "VERIFIED"
    else:
        status = "SUBMITTED"
    return {
        "report_name": latest.report_name,
        "submitted_on": latest.submitted_on.isoformat(),
        "status": status,
        "needs_verification": any(
            not doc.is_eao_uploaded and doc.status.value == "SUBMITTED" and not is_virus_rejected(doc)
            for doc in documents
        ),
    }


class AccountProjectPackageSchema(PackageSchema):
    """Account project package schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    report_groups = fields.Raw(load_only=True)
    other_reports_summary = fields.Function(other_reports_summary)
    items = fields.Function(lambda obj: [])


class AccountProjectSchema(Schema):
    """Account project schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(data_key="id")
    account_id = fields.Int(data_key="account_id")
    project_id = fields.Int(data_key="project_id")
    project = fields.Nested(ProjectSchema, data_key="project")
    latest_packages = fields.List(fields.Nested(AccountProjectPackageSchema), data_key="packages")
    account_project_works = fields.List(fields.Nested(AccountProjectWorkSchema, data_key="account_project_works"))


class StaffAccountProjectPackageSchema(StaffPackageSchema):
    """Account project package schema for staff."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    days_since_submission = fields.Method('get_days_since_submission')
    meta = fields.Method('get_meta')
    report_groups = fields.Raw(load_only=True)
    other_reports_summary = fields.Function(other_reports_summary)
    items = fields.Function(lambda obj: [])

    def get_days_since_submission(self, obj):
        """Get days since submission."""
        if obj.submitted_on:
            days_since = (datetime.now().date() - obj.submitted_on.date()).days
            return max(days_since, 0)
        return None

    def get_meta(self, obj):
        """Get meta."""
        return obj.meta.json if obj.meta else None


class StaffAccountProjectSchema(AccountProjectSchema):
    """Account project schema for staff."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    latest_packages = fields.List(fields.Nested(StaffAccountProjectPackageSchema), data_key="packages")


class StartManagementPlanSchema(Schema):
    """Identify the selected requirement using fields published by Conditions."""

    type = fields.Str(required=True, validate=validate.OneOf(MANAGEMENT_PLAN_RELATED_TYPES))
    condition_number = fields.Str(required=True)
    plan_name = fields.Str(required=True, validate=validate.Length(min=1))
    supporting_condition_numbers = fields.List(fields.Str(), load_default=list)

    @pre_load
    def normalize_condition_numbers(self, data, **kwargs):  # pylint: disable=unused-argument
        """Accept 7, "7" and "a7" from any client. Anything else becomes null and is refused."""
        if not isinstance(data, dict):
            return data
        data = dict(data)
        if "condition_number" in data:
            data["condition_number"] = condition_number_key(data["condition_number"])
        supporting = data.get("supporting_condition_numbers")
        if isinstance(supporting, list):
            data["supporting_condition_numbers"] = [condition_number_key(number) for number in supporting]
        return data

    def handle_error(self, error, data, **kwargs):
        """Return a client error for an incomplete selection on either creation route."""
        raise BadRequestError(f"Invalid management plan selection: {error.messages}") from error

    def load_legacy_package(self, payload):
        """Discard client snapshots and keep only the fields identifying the selection."""
        metadata = payload.get("metadata") or {}
        main = metadata.get("main_condition")
        supporting = metadata.get("supporting_conditions", [])
        if not isinstance(main, dict) or not isinstance(supporting, list):
            raise BadRequestError("Select a main condition and valid supporting conditions.")
        if any(not isinstance(row, dict) for row in supporting):
            raise BadRequestError("Invalid supporting condition.")
        selection = self.load({
            "type": payload["type"],
            "condition_number": main.get("condition_number"),
            "plan_name": main.get("plan_name") or payload.get("name"),
            "supporting_condition_numbers": [row.get("condition_number") for row in supporting],
        })
        # Older forms send one supporting row per plan under the same condition.
        selection["supporting_condition_numbers"] = list(dict.fromkeys(selection["supporting_condition_numbers"]))
        return selection
