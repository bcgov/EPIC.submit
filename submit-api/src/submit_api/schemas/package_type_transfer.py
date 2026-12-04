"""Schema of the package type export file, used to copy a configuration between environments.

The file identifies everything by name (package type, phases, item types) and never carries database ids,
because ids differ per environment.
"""
from marshmallow import EXCLUDE, Schema, ValidationError, fields, validate, validates_schema

from submit_api.models.item_type import SubmissionMethod
from submit_api.schemas.upload_config import UploadConfigSchema


EXPORT_FORMAT = 'epic-submit.package-type'
EXPORT_VERSION = 1


class _TransferSchema(Schema):
    """Base schema that ignores unknown keys."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE


class PhaseRangeTransferSchema(_TransferSchema):
    """Phase range identified by EA Act, work type and phase names."""

    ea_act_name = fields.Str(required=True, validate=validate.Length(min=1))
    work_type_name = fields.Str(required=True, validate=validate.Length(min=1))
    start_phase_name = fields.Str(required=True, validate=validate.Length(min=1))
    end_phase_name = fields.Str(required=False, allow_none=True)


class ItemTypeTransferSchema(_TransferSchema):
    """An item type of the package type, in display order."""

    name = fields.Str(required=True, validate=validate.Length(min=1, max=255))
    submission_method = fields.Str(required=True, validate=validate.OneOf([m.value for m in SubmissionMethod]))
    is_required = fields.Bool(load_default=True)
    upload_config = fields.Nested(UploadConfigSchema, required=False, allow_none=True, load_default=None)


class PackageTypeTransferSchema(_TransferSchema):
    """The package type settings."""

    name = fields.Str(required=True, validate=validate.Length(min=1, max=255))
    title = fields.Str(required=True, validate=validate.Length(min=1, max=255))
    phase_range = fields.Nested(PhaseRangeTransferSchema, required=False, allow_none=True, load_default=None)
    phase_label = fields.Str(required=False, allow_none=True, validate=validate.Length(max=255))
    approval_type = fields.Str(required=False, allow_none=True, validate=validate.OneOf(['A', 'B', 'C']))
    versioning_enabled = fields.Bool(required=True)
    mandatory = fields.Bool(required=True)
    success_message = fields.Str(required=False, allow_none=True)
    item_types = fields.List(fields.Nested(ItemTypeTransferSchema), required=True, validate=validate.Length(min=1))

    @validates_schema
    def validate_unique_item_types(self, data, **kwargs):  # pylint: disable=unused-argument
        """An item type can appear once."""
        names = [item['name'] for item in data.get('item_types') or []]
        if len(names) != len(set(names)):
            raise ValidationError('An item type can only be listed once.', 'item_types')


class PackageTypeExportSchema(_TransferSchema):
    """The whole export file."""

    format = fields.Str(required=True, validate=validate.Equal(EXPORT_FORMAT))
    version = fields.Int(required=True, validate=validate.Equal(EXPORT_VERSION))
    package_type = fields.Nested(PackageTypeTransferSchema, required=True)
