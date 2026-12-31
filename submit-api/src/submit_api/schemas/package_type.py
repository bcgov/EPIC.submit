"""Package type model class.

Manages the package type
"""

from marshmallow import EXCLUDE, Schema, fields
from submit_api.enums.package_type import PackageApprovalType


class PackageTypePhaseSchema(Schema):
    """A phase a package type is mapped to, serialised from a package type phase mapping."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(attribute="phase_id", metadata={"description": "Track phase id"})
    name = fields.Function(
        lambda mapping: mapping.phase.display_name or mapping.phase.name,
        metadata={"description": "Phase display name, falling back to its name"}
    )
    sort_order = fields.Function(lambda mapping: mapping.phase.sort_order, allow_none=True)
    enable_submit = fields.Function(lambda mapping: mapping.phase.enable_submit)
    is_start = fields.Bool(metadata={"description": "Whether this is the first phase of the package type"})
    is_end = fields.Bool(metadata={"description": "Whether this is the last phase of the package type"})


class PackageTypeSchema(Schema):
    """package type schema."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(data_key="id")
    name = fields.Str(data_key="name")
    title = fields.Str(data_key="title", required=False)
    versioning_enabled = fields.Bool(data_key="versioning_enabled")
    success_message = fields.Str(data_key="success_message", required=False)
    mandatory = fields.Bool(data_key="mandatory")
    phases = fields.Nested(
        PackageTypePhaseSchema, many=True, attribute="ordered_phase_mappings", dump_only=True,
        metadata={"description": "Phases the package type can be submitted in, in workflow order"}
    )
    phase_label = fields.Str(data_key="phase_label", allow_none=True)
    approval_type = fields.Enum(data_key="approval_type", enum=PackageApprovalType, required=False)
