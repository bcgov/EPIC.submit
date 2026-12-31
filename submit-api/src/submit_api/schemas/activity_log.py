"""Activity Log Schema for Proponent and Staff Activity Logs."""

from marshmallow import Schema, fields, post_dump
from submit_api.enums.activity_type import ActivityActionType
from submit_api.models.user import UserType


# Decisions whose reason only EAO staff may read.
STAFF_ONLY_NOTE_ACTIONS = frozenset({
    ActivityActionType.NOT_APPROVED.value,
    ActivityActionType.NOT_ACCEPTED.value,
})

# Shown for an acknowledgement. The stored action stays "Acknowledged", so older entries read the same.
ACKNOWLEDGED_SUBMISSION_RECEIPT = "Acknowledged Submission Receipt"


def get_activity_action(action: str, user_type: str) -> str:
    """Map activity log actions based on user type (Proponent/Staff)."""
    action_mapping = {
        ActivityActionType.SUBMITTED_TO_EAO.value: {
            UserType.PROPONENT: ActivityActionType.SUBMITTED_TO_EAO.value,
            UserType.STAFF: ActivityActionType.SUBMITTED_TO_EAO.value,
        },
        ActivityActionType.UPDATED_SUBMISSION.value: {
            UserType.PROPONENT: ActivityActionType.UPDATED_SUBMISSION.value,
            UserType.STAFF: ActivityActionType.UPDATED_SUBMISSION.value,
        },
        ActivityActionType.START_CONSULTATION_CHECK.value: {
            UserType.PROPONENT: ActivityActionType.START_CONSULTATION_CHECK.value,
            UserType.STAFF: ActivityActionType.START_CONSULTATION_CHECK.value,
        },
        ActivityActionType.UPDATE_REQUESTED.value: {
            UserType.PROPONENT: ActivityActionType.UPDATE_REQUESTED.value,
            UserType.STAFF: ActivityActionType.UPDATE_REQUESTED.value,
        },
        ActivityActionType.PASSED_CONSULTATION_CHECK.value: {
            UserType.PROPONENT: ActivityActionType.PASSED_CONSULTATION_CHECK.value,
            UserType.STAFF: ActivityActionType.PASSED_CONSULTATION_CHECK.value,
        },
        ActivityActionType.FAILED_CONSULTATION_CHECK.value: {
            UserType.PROPONENT: ActivityActionType.REVISION_REQUESTED.value,
            UserType.STAFF: ActivityActionType.FAILED_CONSULTATION_CHECK.value,
        },
        ActivityActionType.START_MP_REVIEW.value: {
            UserType.PROPONENT: ActivityActionType.START_MP_REVIEW.value,
            UserType.STAFF: ActivityActionType.START_MP_REVIEW.value,
        },
        ActivityActionType.MP_ACCEPTED.value: {
            UserType.PROPONENT: ActivityActionType.MP_ACCEPTED.value,
            UserType.STAFF: ActivityActionType.MP_ACCEPTED.value,
        },
        ActivityActionType.MP_APPROVED.value: {
            UserType.PROPONENT: ActivityActionType.MP_APPROVED.value,
            UserType.STAFF: ActivityActionType.MP_APPROVED.value,
        },
        ActivityActionType.MP_SATISFIED.value: {
            UserType.PROPONENT: ActivityActionType.MP_SATISFIED.value,
            UserType.STAFF: ActivityActionType.MP_SATISFIED.value,
        },
        ActivityActionType.MP_REVIEW_REJECTED.value: {
            UserType.PROPONENT: ActivityActionType.REVISION_REQUESTED.value,
            UserType.STAFF: ActivityActionType.MP_REVIEW_REJECTED.value,
        },
        ActivityActionType.REVISION_REQUIRED.value: {
            UserType.PROPONENT: ActivityActionType.REVISION_REQUIRED.value,
            UserType.STAFF: ActivityActionType.REVISION_REQUIRED.value,
        },
        ActivityActionType.MP_REVIEW_FAILED.value: {
            UserType.PROPONENT: ActivityActionType.REVISION_REQUIRED.value,
            UserType.STAFF: ActivityActionType.MP_REVIEW_FAILED.value,
        },
        ActivityActionType.ACCEPTED.value: {
            UserType.PROPONENT: ActivityActionType.ACCEPTED.value,
            UserType.STAFF: ActivityActionType.ACCEPTED.value,
        },
        ActivityActionType.NOT_ACCEPTED.value: {
            UserType.PROPONENT: ActivityActionType.NOT_ACCEPTED.value,
            UserType.STAFF: ActivityActionType.NOT_ACCEPTED.value,
        },
        ActivityActionType.ACKNOWLEDGED.value: {
            UserType.PROPONENT: ACKNOWLEDGED_SUBMISSION_RECEIPT,
            UserType.STAFF: ACKNOWLEDGED_SUBMISSION_RECEIPT,
        },
        ActivityActionType.RESUBMISSION_INVITATION.value: {
            UserType.PROPONENT: ActivityActionType.RESUBMISSION_INVITATION.value,
            UserType.STAFF: ActivityActionType.RESUBMISSION_INVITATION.value,
        },
    }

    if action in action_mapping and user_type in action_mapping[action]:
        return action_mapping[action][user_type]
    return action  # Default to the original action if not found


class ActivityLogSchema(Schema):
    """Schema for serializing Activity Log records."""

    action = fields.String(
        required=True,
        metadata={"description": "Action performed (e.g., 'SUBMITTED', 'APPROVED')."},
    )
    activity_at = fields.DateTime(
        format="%Y-%m-%dT%H:%M:%S+00:00",
        metadata={"description": "Timestamp of the activity."},
    )
    entity_type = fields.String(
        required=True, metadata={"description": "Type of entity (e.g., 'SUBMISSION')."}
    )
    entity_id = fields.Integer(
        required=True, metadata={"description": "ID of the related entity."}
    )
    entity_version = fields.Integer(
        required=True, metadata={"description": "Version number of the entity."}
    )
    actor_id = fields.String(
        required=True,
        metadata={"description": "ID of the actor who performed the action."},
    )
    actor_type = fields.String(
        required=True, metadata={"description": "Actor type (e.g., 'USER', 'STAFF')."}
    )
    visibility = fields.String(
        required=True,
        metadata={"description": "Who can see this entry ('PUBLIC' or 'STAFF_ONLY')."},
    )
    note = fields.String(
        required=False,
        metadata={"description": "Additional information provided by staff."},
    )
    decision_date = fields.String(
        required=False,
        metadata={"description": "Used if the decision date is different from activity date."},
    )

    @post_dump
    def apply_action_mapping(self, data, many, **kwargs):
        """Map action based on is_proponent flag from context."""
        is_proponent = self.context.get("is_proponent", False)  # Default to False

        user_type = UserType.PROPONENT if is_proponent else UserType.STAFF

        if is_proponent and data.get("action") in STAFF_ONLY_NOTE_ACTIONS:
            data.pop("note", None)

        data["action"] = get_activity_action(data["action"], user_type)
        return data
