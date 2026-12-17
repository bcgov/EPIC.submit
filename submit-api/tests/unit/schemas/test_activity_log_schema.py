"""Unit tests for the activity log schema wording and reason visibility."""
from datetime import datetime

import pytest

from submit_api.enums.activity_type import ActivityActionType
from submit_api.schemas.activity_log import ActivityLogSchema


def _log(action, note="Missing detail"):
    """Build a history record as a dict."""
    return {
        "action": action,
        "activity_at": datetime(2026, 1, 16),
        "entity_type": "PACKAGE",
        "entity_id": 1,
        "entity_version": 1,
        "actor_id": "staff",
        "actor_type": "STAFF",
        "visibility": "PUBLIC",
        "note": note,
        "decision_date": datetime(2026, 1, 15),
    }


@pytest.mark.parametrize("action", [ActivityActionType.NOT_ACCEPTED.value, ActivityActionType.NOT_APPROVED.value])
def test_staff_see_the_decision_reason(action):
    """EAO staff receive the reason of a not accepted or not approved decision."""
    data = ActivityLogSchema(context={"is_proponent": False}).dump(_log(action))

    assert data["note"] == "Missing detail"
    assert data["action"] == action


@pytest.mark.parametrize("action", [ActivityActionType.NOT_ACCEPTED.value, ActivityActionType.NOT_APPROVED.value])
def test_proponents_do_not_see_the_decision_reason(action):
    """The reason is dropped for the Regulated Party, the decision date stays."""
    data = ActivityLogSchema(context={"is_proponent": True}).dump(_log(action))

    assert "note" not in data
    assert data["decision_date"]
    assert data["action"] == action


def test_proponents_keep_notes_of_other_actions():
    """Only the decision reasons are hidden."""
    data = ActivityLogSchema(context={"is_proponent": True}).dump(_log("Submitted to EAO", note="kept"))

    assert data["note"] == "kept"


def test_accepted_is_worded_the_same_for_both_sides():
    """An Accepted entry reads Accepted for staff and proponents."""
    for is_proponent in (True, False):
        data = ActivityLogSchema(context={"is_proponent": is_proponent}).dump(_log("Accepted", note=None))
        assert data["action"] == "Accepted"
