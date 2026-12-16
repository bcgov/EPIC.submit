"""Access and document integrity on the Other Reports endpoints."""
from unittest.mock import Mock
from uuid import uuid4

import pytest

from submit_api.enums.role import RoleEnum
from submit_api.models.staff_user import StaffUser
from submit_api.models.submission import Submission
from submit_api.models.user import User, UserType
from submit_api.services.condition_api_client import ConditionApiClient
from submit_api.services.package_service import PackageService
from submit_api.utils.roles import EpicSubmitRole
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_account_model,
    factory_account_project_model,
    factory_auth_header,
    factory_project_with_proponent,
    factory_user_model,
)


@pytest.mark.parametrize("roles,read,write,move", [
    ([], 403, 403, 403),
    ([EpicSubmitRole.MP_VIEW.value], 200, 403, 403),
    ([EpicSubmitRole.MP_VIEW.value, EpicSubmitRole.MP_EDIT.value], 200, 201, 400),
])
def test_staff_other_reports(client, session, jwt, monkeypatch, roles, read, write, move):
    """Only upload staff can file and reach destination validation."""
    claims = {**TestJwtClaims.staff_admin_role, "realm_access": {"roles": roles}}
    staff = factory_user_model(auth_guid=claims["preferred_username"])
    session.add(StaffUser(user_id=staff.id, first_name="Jordan", last_name="Lee",
                          work_email_address="jordan@example.com"))
    project = factory_project_with_proponent(epic_guid=str(uuid4()))
    project.has_approved_condition = True
    account = factory_account_model(proponent_id=project.proponent_id)
    ap = factory_account_project_model(account.id, project.id)
    headers = factory_auth_header(jwt=jwt, claims=claims)
    monkeypatch.setattr(ConditionApiClient, "get_report_phases", lambda: ["Operations"])
    url = f"/api/packages/account-projects/{ap.id}/other-reports"
    body = {
        "request_id": str(uuid4()), "condition_reference": "14", "phase": "Operations",
        "report_name": "Dust", "received_date": "2024-01-01",
        "primary": [{"name": "dust.pdf", "url": f"submissions/other-reports/{ap.id}/reports/1.pdf"}],
    }
    assert client.get(url, headers=headers).status_code == read
    response = client.post(url, json=body, headers=headers)
    assert response.status_code == write
    filing_id = response.get_json()["id"] if write == 201 else 1
    if write == 201:
        assert client.post(url, json=body, headers=headers).get_json()["id"] == filing_id
        replacement = {"name": "dust.pdf", "url": f"submissions/other-reports/{ap.id}/reports/2.pdf"}
        for change in ({"report_name": "Changed"}, {"received_date": "2024-01-02"}, {"primary": [replacement]}):
            changed = client.post(url, json={**body, **change}, headers=headers)
            assert changed.status_code == 409
            assert "already saved" in changed.get_json()["message"]
        assert Submission.query.filter_by(report_group_id=filing_id).count() == 1
    assert client.post(f"{url}/{filing_id}/move", json={"package_id": -1}, headers=headers).status_code == move


@pytest.mark.parametrize("staff", [False, True])
def test_protect_other_report_documents(client, session, jwt, monkeypatch, staff):
    """The general document endpoints cannot split a filing, even for staff."""
    account = factory_account_model()
    project = factory_project_with_proponent(epic_guid=str(uuid4()))
    ap = factory_account_project_model(account.id, project.id)
    package = PackageService.create_report_package(session, ap.id)
    user = factory_user_model(user_type=UserType.STAFF if staff else UserType.PROPONENT, session=session)
    role = Mock(account_project_id=ap.id)
    role.role.role_name = RoleEnum.SUBMISSION_ADMIN.value
    actor = Mock(type=user.type, account_user=Mock(roles=[role]))
    monkeypatch.setattr(User, "get_by_guid", lambda _: actor)
    document = Submission(item_id=package.items[0].id, created_by=user.auth_guid, type="DOCUMENT", status="SUBMITTED")
    session.add(document)
    session.flush()

    headers = factory_auth_header(jwt, TestJwtClaims.staff_admin_role)
    url = f"/api/submissions/{document.id}/document"
    payload = {"type": "DOCUMENT", "data": {"name": "new.pdf", "url": "reports/new.pdf", "folder": "reports"}}
    for response in (client.delete(url, headers=headers), client.post(url, json=payload, headers=headers),
                     client.post(f"{url}/move", json=payload, headers=headers)):
        assert response.status_code == 400
        assert "deleted or replaced" in response.get_json()["message"]
