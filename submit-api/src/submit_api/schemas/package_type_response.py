"""Package type response schema.

Schema for package type creation/update response.
"""

from marshmallow import EXCLUDE, Schema, fields


class CreatedItemTypeSchema(Schema):
    """Schema for created item type in response."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(
        required=True,
        metadata={"description": "Created item type ID"}
    )
    name = fields.Str(
        required=True,
        metadata={"description": "Item type name"}
    )
    submission_method = fields.Str(
        required=True,
        metadata={"description": "Submission method (FORM_SUBMISSION or DOCUMENT_UPLOAD)"}
    )


class PackageTypePhaseResponseSchema(Schema):
    """Schema for a phase of a package type in the creation/update response."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(required=True, metadata={"description": "Track phase ID"})
    name = fields.Str(required=True, metadata={"description": "Phase display name"})
    sort_order = fields.Int(required=False, allow_none=True, metadata={"description": "Order in the workflow"})
    enable_submit = fields.Boolean(required=True, metadata={"description": "Whether the phase accepts submissions"})
    is_start = fields.Boolean(required=True, metadata={"description": "Whether this is the start phase"})
    is_end = fields.Boolean(required=True, metadata={"description": "Whether this is the end phase"})


class PackageTypeResponseSchema(Schema):
    """Schema for package type creation/update response."""

    class Meta:  # pylint: disable=too-few-public-methods
        """Exclude unknown fields in the deserialized output."""

        unknown = EXCLUDE

    id = fields.Int(
        required=True,
        metadata={"description": "Package type ID"}
    )
    name = fields.Str(
        required=True,
        metadata={"description": "Package type name"}
    )
    title = fields.Str(
        required=False,
        metadata={"description": "Display title for the package type"}
    )
    phases = fields.List(
        fields.Nested(PackageTypePhaseResponseSchema),
        required=False,
        metadata={"description": "Phases the package type can be submitted in, in workflow order"}
    )
    phase_label = fields.Str(
        required=False,
        allow_none=True,
        metadata={"description": "Text shown to the proponent for the phase range"}
    )
    ea_act_name = fields.Str(
        required=False,
        allow_none=True,
        metadata={"description": "Environmental Assessment Act name (null for package types without phase)"}
    )
    work_type_name = fields.Str(
        required=False,
        allow_none=True,
        metadata={"description": "Work type name (null for package types without phase)"}
    )
    item_type_ids = fields.List(
        fields.Int(),
        required=True,
        metadata={"description": "List of all associated item type IDs"}
    )
    created_item_types = fields.List(
        fields.Nested(CreatedItemTypeSchema),
        required=True,
        metadata={"description": "List of newly created item types (empty if all existed)"}
    )
    created = fields.Boolean(
        required=True,
        metadata={"description": "True if package type newly created, False if updated"}
    )
    mandatory = fields.Boolean(
        required=False,
        metadata={"description": "Whether this package type must be created by the system"}
    )
    approval_type = fields.Str(
        required=False,
        allow_none=True,
        metadata={"description": "Package approval type: A, B, or C"}
    )
    versioning_enabled = fields.Boolean(
        required=False,
        metadata={"description": "Whether this package type supports versioning"}
    )
    success_message = fields.Str(
        required=False,
        allow_none=True,
        metadata={"description": "Success message to display to user after submission"}
    )
