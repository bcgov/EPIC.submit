"""Clients may only move an item through the completion statuses, never set a staff outcome (SUBMIT-1125)."""
from http import HTTPStatus

import pytest

from submit_api.enums.item_status import ItemStatus
from submit_api.models import Item as ItemModel
from tests.utilities.factory_utils import factory_item_model, factory_package_model, setup_authenticated_proponent

CLIENT_SETTABLE_STATUSES = {ItemStatus.NEW, ItemStatus.PARTIALLY_COMPLETED, ItemStatus.COMPLETED}
STAFF_ONLY_STATUSES = sorted(status.value for status in ItemStatus if status not in CLIENT_SETTABLE_STATUSES)


def _form_payload(status=None):
    payload = {"type": "FORM", "data": {"submission_json": {}}}
    if status is not None:
        payload["status"] = status
    return payload


def _new_item(session, jwt):
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_model(account_project=account_project)
    item = factory_item_model(package=package)
    return headers, item


def _item_status(session, item_id):
    session.expire_all()
    return session.get(ItemModel, item_id).status


@pytest.mark.parametrize("status", STAFF_ONLY_STATUSES)
def test_create_submission_rejects_staff_only_item_status(client, session, jwt, status):
    """Creating a submission with a status outside the completion flow returns 400 and leaves the item alone."""
    headers, item = _new_item(session, jwt)

    response = client.post(f"/api/submissions/items/{item.id}", json=_form_payload(status), headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert _item_status(session, item.id) == ItemStatus.NEW


def test_create_submission_rejects_unknown_item_status(client, session, jwt):
    """A value that is not an item status at all is rejected the same way."""
    headers, item = _new_item(session, jwt)

    response = client.post(f"/api/submissions/items/{item.id}", json=_form_payload("NOT_A_STATUS"), headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert _item_status(session, item.id) == ItemStatus.NEW


def test_create_submission_accepts_partially_completed(client, session, jwt):
    """The normal save-as-draft status still updates the item."""
    headers, item = _new_item(session, jwt)

    response = client.post(
        f"/api/submissions/items/{item.id}",
        json=_form_payload(ItemStatus.PARTIALLY_COMPLETED.value),
        headers=headers)

    assert response.status_code == HTTPStatus.CREATED
    assert _item_status(session, item.id) == ItemStatus.PARTIALLY_COMPLETED


def test_create_submission_without_status_leaves_item_unchanged(client, session, jwt):
    """Omitting the status is still allowed and does not touch the item."""
    headers, item = _new_item(session, jwt)

    response = client.post(f"/api/submissions/items/{item.id}", json=_form_payload(), headers=headers)

    assert response.status_code == HTTPStatus.CREATED
    assert _item_status(session, item.id) == ItemStatus.NEW


def test_create_submission_with_empty_status_leaves_item_unchanged(client, session, jwt):
    """The web sends the item's current status back, which is "" for a NEW item; that must still save."""
    headers, item = _new_item(session, jwt)

    response = client.post(f"/api/submissions/items/{item.id}", json=_form_payload(""), headers=headers)

    assert response.status_code == HTTPStatus.CREATED
    assert _item_status(session, item.id) == ItemStatus.NEW


@pytest.mark.parametrize("status", [ItemStatus.PROVIDED.value, ItemStatus.APPROVED.value])
def test_edit_submission_form_rejects_staff_only_item_status(client, session, jwt, status):
    """Editing a form with a staff-only status returns 400 and leaves the item alone."""
    headers, item = _new_item(session, jwt)
    created = client.post(
        f"/api/submissions/items/{item.id}",
        json=_form_payload(ItemStatus.PARTIALLY_COMPLETED.value),
        headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.patch(
        f"/api/submissions/{created.json['id']}/form", json=_form_payload(status), headers=headers)

    assert response.status_code == HTTPStatus.BAD_REQUEST
    assert _item_status(session, item.id) == ItemStatus.PARTIALLY_COMPLETED


def test_edit_submission_form_accepts_partially_completed(client, session, jwt):
    """Editing a form with a completion-flow status still works."""
    headers, item = _new_item(session, jwt)
    created = client.post(f"/api/submissions/items/{item.id}", json=_form_payload(), headers=headers)
    assert created.status_code == HTTPStatus.CREATED

    response = client.patch(
        f"/api/submissions/{created.json['id']}/form",
        json=_form_payload(ItemStatus.PARTIALLY_COMPLETED.value),
        headers=headers)

    assert response.status_code == HTTPStatus.OK
    assert _item_status(session, item.id) == ItemStatus.PARTIALLY_COMPLETED
