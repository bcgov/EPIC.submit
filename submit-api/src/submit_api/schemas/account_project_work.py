"""AccountProjectWork schema.

This module defines the schema for the account_project_work entity.
"""
from marshmallow import EXCLUDE, Schema, fields

from submit_api.schemas.track_work import TrackWorkSchema


class AccountProjectWorkSchema(Schema):
    """Account project work schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(data_key="id")
    work_id = fields.Int(data_key="work_id")
    work = fields.Nested(TrackWorkSchema, data_key="work")
    has_archived_packages = fields.Bool(data_key="has_archived_packages", dump_only=True)
    archived_phase_sort_orders = fields.List(
        fields.Int(), data_key="archived_phase_sort_orders", dump_only=True,
        metadata={"description": "Last-phase sort order of each package type archived for this work"}
    )
