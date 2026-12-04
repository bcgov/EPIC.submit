"""Request schemas for the package type administration endpoints."""
from marshmallow import EXCLUDE, Schema, ValidationError, fields, validate, validates_schema

from submit_api.models.item_type import SubmissionMethod
from submit_api.schemas.upload_config import UploadConfigSchema


class PackageItemTypeLinkSchema(Schema):
    """An item type attached to a package type, in display order."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    item_type_id = fields.Int(required=True, metadata={"description": "Existing item type ID"})
    is_required = fields.Bool(load_default=True, metadata={"description": "Whether the item is required"})


class PackageTypeUpdateSchema(Schema):
    """Partial update of a package type; omitted fields keep their current value."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    package_type_name = fields.Str(
        required=False, metadata={"description": "Must match the current name; the name cannot be changed"}
    )
    package_type_title = fields.Str(
        required=False, validate=validate.Length(min=1, max=255), metadata={"description": "Display title"}
    )
    phase_label = fields.Str(required=False, allow_none=True, validate=validate.Length(max=255))
    mandatory = fields.Bool(required=False)
    approval_type = fields.Str(required=False, allow_none=True, validate=validate.OneOf(['A', 'B', 'C']))
    versioning_enabled = fields.Bool(required=False)
    success_message = fields.Str(required=False, allow_none=True)
    ea_act_name = fields.Str(required=False)
    work_type_name = fields.Str(required=False)
    phase_name = fields.Str(required=False)
    end_phase_name = fields.Str(required=False, allow_none=True)
    item_types = fields.List(
        fields.Nested(PackageItemTypeLinkSchema), required=False, validate=validate.Length(min=1),
        metadata={"description": "Item types in display order; replaces the current list"}
    )

    @validates_schema
    def validate_phase_fields(self, data, **kwargs):  # pylint: disable=unused-argument
        """Require the whole start phase triple when any part of it is provided."""
        provided = [name for name in ('ea_act_name', 'work_type_name', 'phase_name') if data.get(name)]
        if 0 < len(provided) < 3:
            raise ValidationError('Provide ea_act_name, work_type_name and phase_name together')
        if not provided and data.get('end_phase_name'):
            raise ValidationError('end_phase_name requires ea_act_name, work_type_name and phase_name')


class ItemTypeCreateSchema(Schema):
    """Create an item type."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    name = fields.Str(required=True, validate=validate.Length(min=1, max=255))
    submission_method = fields.Str(required=True, validate=validate.OneOf([m.value for m in SubmissionMethod]))
    upload_config = fields.Nested(UploadConfigSchema, required=False, allow_none=True)


class ItemTypeUpdateSchema(Schema):
    """Update the submission method and/or the upload configuration of an item type."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    name = fields.Str(required=False, metadata={"description": "Must match the current name"})
    submission_method = fields.Str(
        required=False, validate=validate.OneOf([m.value for m in SubmissionMethod]),
        metadata={"description": "New submission method; allowed only while no package contains the item type"}
    )
    upload_config = fields.Nested(
        UploadConfigSchema, required=False, allow_none=True,
        metadata={"description": "Upload layout; omit to keep the current one. Cleared when switching to a form."}
    )

    @validates_schema
    def validate_has_change(self, data, **kwargs):  # pylint: disable=unused-argument
        """Require a submission method or an upload configuration."""
        if 'upload_config' not in data and not data.get('submission_method'):
            raise ValidationError('Provide submission_method or upload_config.')
