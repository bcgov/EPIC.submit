"""Item schema class.

Manages the item schema
"""

from marshmallow import EXCLUDE, Schema, fields

from submit_api.models.item_type import SubmissionMethod


class ItemTypeSchema(Schema):
    """item type schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(data_key="id")
    name = fields.Str(data_key="name")
    submission_method = fields.Enum(data_key="submission_method", enum=SubmissionMethod)
    upload_config = fields.Raw(
        data_key="upload_config", allow_none=True,
        metadata={"description": "Upload layout of a DOCUMENT_UPLOAD item type; null when none is saved"}
    )
