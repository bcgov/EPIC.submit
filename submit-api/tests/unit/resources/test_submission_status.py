"""Authorization tests for PATCH /api/submissions/<id>/status.

Changing a document's status is a staff decision. Only staff with the package's
edit role may do it (the GIS role for GIS documents), and acknowledging also needs
the package's approve role. Proponents may not, on their own package or anyone else's.
"""

import copy
from http import HTTPStatus

from faker import Faker

from submit_api.enums.package_type import PackageApprovalType
from submit_api.models import AccountProjectWork, ItemType, PackageType, StaffUser, StaffUserWork, db
from submit_api.models.item_type import SubmissionMethod
from submit_api.models.submission import SubmissionStatus
from submit_api.utils.constants import GIS_ITEM_TYPE_NAME
from submit_api.utils.roles import EpicSubmitRole
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_account_model, factory_account_project_model, factory_auth_header, factory_document_submission_model,
    factory_item_model, factory_package_model, factory_project_model, factory_track_phase,
    factory_track_work, factory_user_model, setup_authenticated_proponent)


fake = Faker()

STATUS_URL = "/api/submissions/{}/status"


def _package_type(session, approval_type=PackageApprovalType.A):
    """Persist a non-MP, non-versioned package type with the given approval type."""
    package_type = PackageType(
        name=f"PT {fake.uuid4()}", title="Title", versioning_enabled=False, approval_type=approval_type)
    session.add(package_type)
    session.flush()
    return package_type


def _account_project():
    """Create an account project under a fresh proponent (the factory default id 1234 collides)."""
    account = factory_account_model(proponent_id=fake.random_int(100000, 999999))
    project = factory_project_model(name=fake.uuid4(), proponent_id=account.proponent_id)
    return factory_account_project_model(account.id, project.id)


def _package(session, account_project=None, approval_type=PackageApprovalType.A):
    """Create a package (eao_* roles apply: no work, not MP) with the given approval type."""
    package = factory_package_model(account_project=account_project or _account_project())
    package.type_id = _package_type(session, approval_type).id
    session.flush()
    return package


def _work_package(session, approval_type=PackageApprovalType.A):
    """Create a package attached to an account project work; return the package and its work."""
    phase = factory_track_phase(session)
    account_project = _account_project()
    work = factory_track_work(session, account_project.project_id, phase_id=phase.id)
    apw = AccountProjectWork.get_or_create(account_project.id, work.id)
    package = factory_package_model(account_project=account_project)
    package.account_project_work_id = apw.id
    package.type_id = _package_type(session, approval_type).id
    session.flush()
    return package, work


def _gis_item_type_id():
    """Return the Geospatial Information item type id, creating it if the test DB lacks it."""
    item_type = ItemType.query.filter_by(name=GIS_ITEM_TYPE_NAME).first()
    if not item_type:
        item_type = ItemType(name=GIS_ITEM_TYPE_NAME, submission_method=SubmissionMethod.DOCUMENT_UPLOAD)
        db.session.add(item_type)
        db.session.flush()
    return item_type.id


def _document(package, status, item_type_id=1):
    """Create an item on the package holding one document submission with the given status."""
    item = factory_item_model(package=package, item_type_id=item_type_id)
    uploader = factory_user_model(auth_guid=fake.uuid4())
    return factory_document_submission_model(item, created_by=uploader.auth_guid, status=status)


def _staff(session, jwt, roles, staff_profile=False):
    """Create a staff user holding exactly ``roles``; return auth headers and the StaffUser (if any)."""
    claims = copy.deepcopy(TestJwtClaims.staff_admin_role.value)
    claims["preferred_username"] = f"{fake.uuid4()}@idir"
    claims["realm_access"]["roles"] = list(roles)
    claims["resource_access"] = {}
    user = factory_user_model(auth_guid=claims["preferred_username"])
    staff_user = None
    if staff_profile:
        staff_user = StaffUser.create_staff_user(
            {"first_name": "S", "last_name": "U", "work_email_address": fake.email(), "user_id": user.id})
        session.flush()
    return factory_auth_header(jwt=jwt, claims=claims), staff_user


def _assigned_work_staff(session, jwt, roles, work):
    """Create staff holding ``roles`` with an active assignment to ``work``; return auth headers."""
    headers, staff_user = _staff(session, jwt, roles, staff_profile=True)
    StaffUserWork.get_or_create(staff_user.id, work.id)
    session.flush()
    return headers


def _patch(client, submission, status, headers):
    return client.patch(STATUS_URL.format(submission.id), json={"status": status}, headers=headers)


def _assert_unchanged(session, submission, expected):
    session.refresh(submission)
    assert submission.status == expected


# --- proponents ---------------------------------------------------------------------------------

def test_proponent_cannot_verify_own_document(client, session, jwt):
    """A proponent cannot verify a document in their own package."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    submission = _document(_package(session, account_project), SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.SUBMITTED)


def test_proponent_cannot_change_other_account_document(client, session, jwt):
    """A proponent cannot undo staff's verification on another account's document."""
    headers, _ = setup_authenticated_proponent(session, jwt)
    submission = _document(_package(session), SubmissionStatus.VERIFIED)

    response = _patch(client, submission, SubmissionStatus.SUBMITTED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.VERIFIED)


def test_proponent_noop_status_is_forbidden(client, session, jwt):
    """Asking for the current status must not return the submission without authorization."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    submission = _document(_package(session, account_project), SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, SubmissionStatus.SUBMITTED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN


def test_proponent_invalid_status_is_forbidden(client, session, jwt):
    """Authorization runs before payload validation, so a payload the schema rejects is 403, not 400.

    The schema accepts any string, so the status must be a non-string to fail validation.
    """
    headers, account_project = setup_authenticated_proponent(session, jwt)
    submission = _document(_package(session, account_project), SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, 123, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN


# --- staff, non-work packages (eao_* roles) -------------------------------------------------------

def test_view_only_staff_cannot_verify(client, session, jwt):
    """Staff with eao_view only cannot verify."""
    headers, _ = _staff(session, jwt, [EpicSubmitRole.EAO_VIEW.value])
    submission = _document(_package(session), SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.SUBMITTED)


def test_eao_edit_staff_can_verify_and_undo(client, session, jwt):
    """Staff with eao_edit can verify a document and undo the verification."""
    headers, _ = _staff(session, jwt, [EpicSubmitRole.EAO_VIEW.value, EpicSubmitRole.EAO_EDIT.value])
    submission = _document(_package(session), SubmissionStatus.SUBMITTED)

    verify = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)
    assert verify.status_code == HTTPStatus.OK
    assert verify.get_json()["status"] == SubmissionStatus.VERIFIED.value

    undo = _patch(client, submission, SubmissionStatus.SUBMITTED.value, headers)
    assert undo.status_code == HTTPStatus.OK
    assert undo.get_json()["status"] == SubmissionStatus.SUBMITTED.value


def test_full_access_can_verify(client, session, jwt):
    """full_access staff can verify."""
    headers, _ = _staff(session, jwt, [EpicSubmitRole.FULL_ACCESS.value])
    submission = _document(_package(session), SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.OK


# --- staff, work packages (w_* roles + assignment) -----------------------------------------------

def test_unassigned_work_staff_cannot_verify(client, session, jwt):
    """Staff with w_edit but no assignment to the package's work cannot verify."""
    package, _ = _work_package(session)
    headers, _ = _staff(session, jwt, [EpicSubmitRole.W_VIEW.value, EpicSubmitRole.W_EDIT.value],
                        staff_profile=True)
    submission = _document(package, SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.SUBMITTED)


def test_assigned_work_staff_can_verify(client, session, jwt):
    """Staff with w_edit assigned to the package's work can verify."""
    package, work = _work_package(session)
    headers = _assigned_work_staff(session, jwt, [EpicSubmitRole.W_VIEW.value, EpicSubmitRole.W_EDIT.value], work)
    submission = _document(package, SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.OK


def test_acknowledge_requires_approve_outside_work_package(client, session, jwt):
    """Outside a work package, acknowledging needs the approve role; edit alone is not enough."""
    headers, _ = _staff(session, jwt, [EpicSubmitRole.EAO_VIEW.value, EpicSubmitRole.EAO_EDIT.value])
    submission = _document(_package(session), SubmissionStatus.VERIFIED)

    response = _patch(client, submission, SubmissionStatus.ACKNOWLEDGED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.VERIFIED)


def test_acknowledge_with_approve_succeeds(client, session, jwt):
    """Staff with w_edit and w_extended_edit on an assigned work can acknowledge."""
    package, work = _work_package(session, PackageApprovalType.B)
    roles = [EpicSubmitRole.W_VIEW.value, EpicSubmitRole.W_EDIT.value, EpicSubmitRole.W_EXTENDED_EDIT.value]
    headers = _assigned_work_staff(session, jwt, roles, work)
    submission = _document(package, SubmissionStatus.VERIFIED)

    response = _patch(client, submission, SubmissionStatus.ACKNOWLEDGED.value, headers)

    assert response.status_code == HTTPStatus.OK
    assert response.get_json()["status"] == SubmissionStatus.ACKNOWLEDGED.value


def test_acknowledge_with_edit_role_on_work_package_succeeds(client, session, jwt):
    """Team Member (w_edit, no w_extended_edit) assigned to the work can acknowledge."""
    package, work = _work_package(session, PackageApprovalType.B)
    headers = _assigned_work_staff(session, jwt, [EpicSubmitRole.W_VIEW.value, EpicSubmitRole.W_EDIT.value], work)
    submission = _document(package, SubmissionStatus.VERIFIED)

    response = _patch(client, submission, SubmissionStatus.ACKNOWLEDGED.value, headers)

    assert response.status_code == HTTPStatus.OK
    assert response.get_json()["status"] == SubmissionStatus.ACKNOWLEDGED.value


def test_acknowledge_with_edit_role_unassigned_forbidden(client, session, jwt):
    """w_edit on a work the user is not assigned to cannot acknowledge."""
    package, _ = _work_package(session, PackageApprovalType.B)
    headers, _ = _staff(session, jwt, [EpicSubmitRole.W_VIEW.value, EpicSubmitRole.W_EDIT.value],
                        staff_profile=True)
    submission = _document(package, SubmissionStatus.VERIFIED)

    response = _patch(client, submission, SubmissionStatus.ACKNOWLEDGED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.VERIFIED)


# --- GIS documents ------------------------------------------------------------------------------

def test_gis_document_requires_gis_role(client, session, jwt):
    """eao_edit alone cannot verify a GIS document."""
    headers, _ = _staff(session, jwt, [EpicSubmitRole.EAO_VIEW.value, EpicSubmitRole.EAO_EDIT.value])
    submission = _document(_package(session), SubmissionStatus.SUBMITTED, item_type_id=_gis_item_type_id())

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.SUBMITTED)


def test_gis_role_can_verify_gis_document(client, session, jwt):
    """gis_extended_edit can verify a GIS document."""
    headers, _ = _staff(session, jwt, [EpicSubmitRole.GIS_EXTENDED_EDIT.value])
    submission = _document(_package(session), SubmissionStatus.SUBMITTED, item_type_id=_gis_item_type_id())

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.OK


def test_gis_role_alone_cannot_change_non_gis_document(client, session, jwt):
    """gis_extended_edit does not stand in for eao_edit on a non-GIS document in a non-work package."""
    headers, _ = _staff(session, jwt, [EpicSubmitRole.GIS_EXTENDED_EDIT.value])
    submission = _document(_package(session), SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.SUBMITTED)


def test_gis_default_assigned_can_verify_gis_document(client, session, jwt):
    """gis_default can verify a GIS document on a work the user is assigned to."""
    package, work = _work_package(session)
    headers = _assigned_work_staff(session, jwt, [EpicSubmitRole.GIS_DEFAULT.value], work)
    submission = _document(package, SubmissionStatus.SUBMITTED, item_type_id=_gis_item_type_id())

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.OK
    assert response.get_json()["status"] == SubmissionStatus.VERIFIED.value


def test_gis_default_unassigned_cannot_verify_gis_document(client, session, jwt):
    """gis_default on a work the user is not assigned to cannot verify a GIS document."""
    package, _ = _work_package(session)
    headers, _ = _staff(session, jwt, [EpicSubmitRole.GIS_DEFAULT.value], staff_profile=True)
    submission = _document(package, SubmissionStatus.SUBMITTED, item_type_id=_gis_item_type_id())

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.SUBMITTED)


def test_gis_default_cannot_verify_gis_document_outside_work(client, session, jwt):
    """gis_default grants nothing on a package that does not belong to a work."""
    headers, _ = _staff(session, jwt, [EpicSubmitRole.GIS_DEFAULT.value], staff_profile=True)
    submission = _document(_package(session), SubmissionStatus.SUBMITTED, item_type_id=_gis_item_type_id())

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.SUBMITTED)


def test_gis_default_assigned_cannot_verify_non_gis_document(client, session, jwt):
    """gis_default does not stand in for w_edit on a non-GIS document."""
    package, work = _work_package(session)
    headers = _assigned_work_staff(session, jwt, [EpicSubmitRole.GIS_DEFAULT.value], work)
    submission = _document(package, SubmissionStatus.SUBMITTED)

    response = _patch(client, submission, SubmissionStatus.VERIFIED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.SUBMITTED)


def test_acknowledge_with_inactive_assignment_forbidden(client, session, jwt):
    """w_edit and w_extended_edit with an inactive assignment on the work cannot acknowledge."""
    package, work = _work_package(session, PackageApprovalType.B)
    roles = [EpicSubmitRole.W_VIEW.value, EpicSubmitRole.W_EDIT.value, EpicSubmitRole.W_EXTENDED_EDIT.value]
    headers, staff_user = _staff(session, jwt, roles, staff_profile=True)
    StaffUserWork.get_or_create(staff_user.id, work.id, role="TEAM_LEAD").is_active = False
    session.flush()
    submission = _document(package, SubmissionStatus.VERIFIED)

    response = _patch(client, submission, SubmissionStatus.ACKNOWLEDGED.value, headers)

    assert response.status_code == HTTPStatus.FORBIDDEN
    _assert_unchanged(session, submission, SubmissionStatus.VERIFIED)
