"""Schema of the package type export file, used to copy a configuration between environments.

The file identifies everything by name (package type, phases, item types) and never carries database ids,
because ids differ per environment.
"""
from marshmallow import EXCLUDE, Schema, ValidationError, fields, validate, validates_schema

from submit_api.models.item_type import SubmissionMethod
from submit_api.schemas.upload_config import UploadConfigSchema


EXPORT_FORMAT = 'epic-submit.package-type'
EXPORT_VERSION = 2
# Version 1 listed a start and an end phase; version 2 lists every phase. Both are accepted on import.
SUPPORTED_EXPORT_VERSIONS = (1, 2)


class _TransferSchema(Schema):
    """Base schema that ignores unknown keys."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE


class PhaseRangeTransferSchema(_TransferSchema):
    """Phases identified by EA Act, work type and phase names.

    Version 2 files list every phase in `phase_names`. Version 1 files have `start_phase_name` and an optional
    `end_phase_name`, which are read as the two phases of the package type.
    """

    ea_act_name = fields.Str(required=True, validate=validate.Length(min=1))
    work_type_name = fields.Str(required=True, validate=validate.Length(min=1))
    phase_names = fields.List(fields.Str(validate=validate.Length(min=1)), required=False)
    start_phase_name = fields.Str(required=False, validate=validate.Length(min=1))
    end_phase_name = fields.Str(required=False, allow_none=True)

    @validates_schema
    def validate_phases(self, data, **kwargs):  # pylint: disable=unused-argument
        """Require either the phase_names list or a start phase name, not both."""
        has_names = bool(data.get('phase_names'))
        has_start = bool(data.get('start_phase_name'))
        if has_names == has_start:
            raise ValidationError('Provide phase_names, or start_phase_name for older files, but not both.')
        if has_names and data.get('end_phase_name'):
            raise ValidationError('end_phase_name is only used together with start_phase_name.')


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
    version = fields.Int(required=True, validate=validate.OneOf(SUPPORTED_EXPORT_VERSIONS))
    package_type = fields.Nested(PackageTypeTransferSchema, required=True)
