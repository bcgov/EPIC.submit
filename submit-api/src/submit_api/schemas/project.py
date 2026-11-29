"""Project schema.

This module defines the schema for the project entity.
"""
from datetime import datetime

from marshmallow import EXCLUDE, Schema, fields, validate

from submit_api.exceptions import BadRequestError
from submit_api.enums.package_type import MANAGEMENT_PLAN_RELATED_TYPES
from submit_api.schemas.package import PackageSchema, StaffPackageSchema
from submit_api.schemas.proponent import ProponentSchema
from submit_api.schemas.account_project_work import AccountProjectWorkSchema
from submit_api.schemas.track_work import TrackWorkSchema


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


class AccountProjectPackageSchema(PackageSchema):
    """Account project package schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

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
    condition_number = fields.Int(required=True, strict=True)
    plan_name = fields.Str(required=True, validate=validate.Length(min=1))
    supporting_condition_numbers = fields.List(fields.Int(strict=True), load_default=list)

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
