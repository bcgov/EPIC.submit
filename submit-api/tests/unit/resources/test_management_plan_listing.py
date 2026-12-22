"""The two project cards share the same requirements and package identity."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, UTC
from threading import Barrier
from unittest.mock import Mock

import pytest
from requests.exceptions import HTTPError
from sqlalchemy.orm import scoped_session, sessionmaker
from werkzeug.exceptions import BadGateway

from submit_api.enums.role import RoleEnum
from submit_api.models.internal_staff_document import InternalStaffDocument, InternalStaffDocumentType
from submit_api.models.package import Package
from submit_api.models.proponent import Proponent
from submit_api.services.condition_api_client import ConditionApiClient
from submit_api.services.package_service import PackageService
from tests.utilities.factory_scenarios import TestJwtClaims, TestPackageScenarios
from tests.utilities.factory_utils import (
    factory_account_model, factory_account_project_model, factory_auth_header, factory_project_model,
    factory_user_model, setup_authenticated_proponent,
)


def condition(number, name, flag="requires_management_plan"):
    """Build one external Conditions row. Conditions sends the number as text."""
    return {"condition_number": str(number), "condition_name": f"Condition {number}", "plan_name": name,
            "condition_attributes": {flag: "true"}}


@pytest.fixture
def certificate(monkeypatch):
    """Two obligations share a condition and a third shares a name."""
    rows = [condition(30, "Water Plan"), condition(30, "Aquatic Plan"), condition(2, "Water Plan"),
            condition(8, "Monitoring Terms", "requires_iem_terms_of_engagement")]
    monkeypatch.setattr(ConditionApiClient, "get_project_conditions", lambda guid: rows)
    return rows


def test_start_from_either_card(client, session, jwt, certificate):
    """Only the selected main requirement moves. Retrying returns the same package."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    claims = TestJwtClaims.staff_admin_role
    factory_user_model(auth_guid=claims["preferred_username"])
    staff = factory_auth_header(jwt, claims)

    for viewer in [headers, staff]:
        active, pending, completed = client.get(url, headers=viewer).json["groups"]
        assert active["count"] == completed["count"] == 0
        assert [row["condition_number"] for row in pending["rows"]] == ["2", "8", "30", "30"]
    assert Package.query.filter_by(account_project_id=project.id).count() == 0

    selection = {"condition_number": 30, "plan_name": "  WATER   plan", "type": "Management Plan",
                 "supporting_condition_numbers": [2]}
    assert client.post(url, headers=staff, json=selection).status_code == 403
    created = client.post(url, headers=headers, json=selection)
    assert created.status_code == 201
    assert created.json["meta"]["main_condition"] == certificate[0]
    assert [row["condition_number"] for row in created.json["meta"]["supporting_conditions"]] == ["2"]
    repeated = client.post(url, headers=headers, json=selection)
    assert repeated.status_code == 200
    assert repeated.json["id"] == created.json["id"]

    for viewer, expected_status in [(headers, "NEW"), (staff, "CREATED")]:
        active, pending, _ = client.get(url, headers=viewer).json["groups"]
        assert [row["id"] for row in active["rows"]] == [created.json["id"]]
        assert active["rows"][0]["status"] == [expected_status]
        assert [(row["condition_number"], row["plan_name"]) for row in pending["rows"]] == [
            ("2", "Water Plan"), ("8", "Monitoring Terms"), ("30", "Aquatic Plan")]


@pytest.mark.parametrize("role,expected_groups,expected_post_status", [
    (RoleEnum.SPECIFIC_SUBMISSION_CONTRIBUTOR.value, ["active", "review_completed"], 403),
    # SUBMISSION_ADMIN holds CREATE_PACKAGE, so the empty payload passes authorization and fails validation.
    (RoleEnum.SUBMISSION_ADMIN.value, ["active", "not_started", "review_completed"], 400),
])
def test_collaborator_permissions(client, session, jwt, certificate, role, expected_groups, expected_post_status):
    """Project-specific roles control both group visibility and creation."""
    headers, project = setup_authenticated_proponent(session, jwt, role)
    url = f"/api/projects/{project.id}/management-plans"
    assert [group["group"] for group in client.get(url, headers=headers).json["groups"]] == expected_groups
    assert client.post(url, headers=headers, json={}).status_code == expected_post_status


def test_invalid_selection(client, session, jwt, certificate):
    """A stale plan or invalid supporting condition cannot start a package."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    selection = {"condition_number": 8, "plan_name": "Monitoring Terms", "type": "IEM"}
    for supporting in [[8], ["8"], [30, 30], [30, "30"], [999], ["A-7"], [None]]:
        response = client.post(url, headers=headers, json={**selection, "supporting_condition_numbers": supporting})
        assert response.status_code == 400
    certificate.clear()
    assert client.post(url, headers=headers, json=selection).status_code == 409
    assert Package.query.filter_by(account_project_id=project.id).count() == 0


def test_alphanumeric_condition_numbers(client, session, jwt, certificate):
    """Numbers are shown as written, listed in natural order and matched without regard to case."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    certificate[:] = [condition(number, "Water Plan") for number in ["a10", "10", "A2", "7A", "7"]]
    pending = client.get(url, headers=headers).json["groups"][1]
    assert [row["condition_number"] for row in pending["rows"]] == ["7", "7A", "10", "A2", "a10"]

    selection = {"condition_number": "a2", "plan_name": "Water Plan", "type": "Management Plan"}
    assert client.post(url, headers=headers, json={
        **selection, "supporting_condition_numbers": ["A2"]}).status_code == 400
    created = client.post(url, headers=headers, json={**selection, "supporting_condition_numbers": ["A10", "7"]})
    assert created.status_code == 201
    assert created.json["meta"]["main_condition"]["condition_number"] == "A2"
    assert [row["condition_number"] for row in created.json["meta"]["supporting_conditions"]] == ["a10", "7"]
    pending = client.get(url, headers=headers).json["groups"][1]
    assert [row["condition_number"] for row in pending["rows"]] == ["7", "7A", "10", "a10"]
    assert not pending["warnings"]


@pytest.mark.parametrize("source,snapshot", [("30", 30), (30, 30), (30, "30")])
def test_whole_number_snapshots_still_match(client, session, jwt, certificate, source, snapshot):
    """A plan started before numbers became text stays started, whichever form Conditions sends."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    certificate[:] = [{**condition(30, "Water Plan"), "condition_number": source}]
    payload = TestPackageScenarios.get_payload(plan_name="Water Plan", condition_number=snapshot)
    package = PackageService.create_first_package(project.id, payload)
    pending = client.get(url, headers=headers).json["groups"][1]
    assert pending["rows"] == [] and not pending["warnings"]
    assert pending["started_plans"] == [
        {"type": "Management Plan", "condition_number": "30", "plan_name": "Water Plan", "package_id": package.id}]


def test_existing_package_during_source_outage(client, session, jwt, certificate, monkeypatch):
    """An existing package remains available when outstanding requirements cannot be loaded."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    selection = {"condition_number": 8, "plan_name": "Monitoring Terms", "type": "IEM"}
    created = client.post(url, headers=headers, json=selection)
    assert created.status_code == 201
    package = Package.find_by_id(created.json["id"])

    def unavailable(guid):
        raise BadGateway("Could not load conditions.")

    monkeypatch.setattr(ConditionApiClient, "get_project_conditions", unavailable)
    assert client.post(url, headers=headers, json=selection).json["id"] == package.id
    active, pending, _ = client.get(url, headers=headers).json["groups"]
    assert active["rows"][0]["id"] == package.id
    assert pending["error"] and pending["count"] is None


def test_concurrent_start_returns_one_package(app, db, monkeypatch, certificate):
    """Two independent transactions starting the same plan share its original package."""
    # The standard session fixture binds to a single rollback-only connection.
    # Give each worker its own connection so PostgreSQL exercises the real row lock.
    monkeypatch.setattr(db, "session", scoped_session(sessionmaker(bind=db.engine)))
    # This test commits outside the rollback fixture, so it must own and remove its parent proponent too.
    proponent = Proponent(id=-1095, name="Concurrent plan test")
    db.session.add(proponent)
    db.session.flush()
    account = factory_account_model(proponent_id=proponent.id)
    project = factory_project_model(name="Concurrent plan creation", proponent_id=proponent.id)
    account_project = factory_account_project_model(account.id, project.id)
    account_project_id = account_project.id
    db.session.commit()
    start_together = Barrier(2)

    def start_plan():
        with app.app_context():
            start_together.wait(timeout=10)
            package, created = PackageService.start_management_plan(
                account_project_id, {"type": "IEM", "condition_number": 8, "plan_name": "Monitoring Terms",
                                     "supporting_condition_numbers": []}
            )
            return package.id, created

    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            first = executor.submit(start_plan)
            second = executor.submit(start_plan)
            results = [first.result(timeout=20), second.result(timeout=20)]
        assert len({package_id for package_id, _ in results}) == 1
        assert sorted(created for _, created in results) == [False, True]
    finally:
        db.session.delete(account)
        db.session.delete(project)
        db.session.flush()
        db.session.delete(proponent)
        db.session.commit()

    with db.session.begin():
        assert db.session.get(Proponent, -1095) is None


def test_ambiguous_certificate_prevents_creation(client, session, jwt, certificate):
    """Duplicate source keys cannot silently collapse two obligations into one."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    certificate.append(condition(30, " WATER  PLAN "))
    pending = client.get(url, headers=headers).json["groups"][1]
    assert pending["count"] == 3
    assert any("Water Plan" in warning for warning in pending["warnings"])
    selection = {"condition_number": 30, "plan_name": "Water Plan", "type": "Management Plan"}
    assert client.post(url, headers=headers, json=selection).status_code == 409
    selection.update(condition_number=8, plan_name="Monitoring Terms", type="IEM")
    assert client.post(url, headers=headers, json=selection).status_code == 201


def test_package_in_another_project_does_not_fulfill_plan(client, session, jwt, certificate):
    """The scope of a requirement is the account project, even for identical names and numbers."""
    headers, project = setup_authenticated_proponent(session, jwt)
    other = factory_project_model(name="Another certificate")
    other_project = factory_account_project_model(project.account_id, other.id)
    payload = TestPackageScenarios.get_payload(plan_name="Water Plan", condition_number=30)
    PackageService.create_first_package(other_project.id, payload)

    other_url = f"/api/projects/{other_project.id}/management-plans"
    assert client.get(other_url, headers=headers).status_code == 403
    url = f"/api/projects/{project.id}/management-plans"
    assert client.get(url, headers=headers).json["groups"][1]["count"] == len(certificate)
    selection = {"condition_number": 30, "plan_name": "Water Plan", "type": "Management Plan"}
    assert client.post(url, headers=headers, json=selection).status_code == 201


def test_completed_latest_version_keeps_requirement_started(client, session, jwt, certificate):
    """Only the latest version appears, including after review completion."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    selection = {"condition_number": "8", "plan_name": "Monitoring Terms", "type": "IEM"}
    original = client.post(url, headers=headers, json=selection).json
    latest = PackageService.create_new_package_from_original(original["id"], session)
    # A later version has its own display data. The original still identifies the requirement.
    latest.meta.json = {"supporting_conditions": []}
    latest.completed_on = datetime.now(UTC)
    session.commit()

    active, pending, completed = client.get(url, headers=headers).json["groups"]
    assert active["count"] == 0
    assert pending["count"] == len(certificate) - 1
    assert [row["id"] for row in completed["rows"]] == [latest.id]
    assert pending["started_plans"] == [{**selection, "package_id": latest.id}]
    assert client.post(url, headers=headers, json=selection).json["id"] == latest.id


@pytest.mark.parametrize("status,body,expected", [
    (200, {"conditions": []}, []),
    (404, {"message": "Condition not found"}, []),
    (404, {"message": "Route not found"}, None),
    (503, {}, None),
])
def test_conditions_client_distinguishes_empty_certificate_from_error(app, monkeypatch, status, body, expected):
    """Only an empty certificate should produce a zero count."""
    monkeypatch.setitem(app.config, "CONDITION_API_BASE_URL", "https://conditions.example")
    response = Mock(status_code=status)
    response.json.return_value = body
    if status >= 400:
        response.raise_for_status.side_effect = HTTPError()
    get = Mock(return_value=response)
    monkeypatch.setattr("submit_api.services.condition_api_client.requests.get", get)
    if expected is None:
        with pytest.raises(BadGateway):
            ConditionApiClient.get_project_conditions("project-guid")
    else:
        assert ConditionApiClient.get_project_conditions("project-guid") == expected
    get.assert_called_once_with("https://conditions.example/api/conditions/project/project-guid",
                                params={"include_attributes": "true"}, timeout=30)


@pytest.mark.parametrize("legacy", [False, True])
def test_start_requires_an_approved_selection(client, session, jwt, certificate, legacy):
    """Both public routes reject missing or stale plan keys before writing anything."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    selection = {"type": "Management Plan", "condition_number": 30, "plan_name": "Removed"}
    payload = selection
    if legacy:
        url = f"/api/packages/account-projects/{project.id}"
        payload = {"type": selection["type"], "name": "Water Plan", "metadata": {"main_condition": selection}}
    assert client.post(url, headers=headers, json=payload).status_code == 409
    del selection["plan_name"]
    payload.pop("name", None)
    assert client.post(url, headers=headers, json=payload).status_code == 400
    assert Package.query.filter_by(account_project_id=project.id).count() == 0


def test_legacy_create_resolves_package_name_against_certificate(client, session, jwt, certificate):
    """Release clients may send the resolved plan name only in the package name."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/packages/account-projects/{project.id}"
    payload = TestPackageScenarios.get_payload(plan_name="Water Plan", condition_number=30)
    del payload["metadata"]["main_condition"]["plan_name"]
    payload["name"] = "Unknown plan"
    assert client.post(url, headers=headers, json=payload).status_code == 409
    payload["name"] = " water PLAN "
    created = client.post(url, headers=headers, json=payload)
    assert created.status_code == 201
    assert created.json["meta"]["main_condition"] == certificate[0]
    assert client.post(url, headers=headers, json=payload).json["id"] == created.json["id"]


def test_legacy_create_uses_certificate_and_keeps_internal_documents_private(client, session, jwt, certificate,
                                                                             monkeypatch):
    """Staff-only document metadata stays private on listing and retries through either route."""
    headers, project = setup_authenticated_proponent(session, jwt)
    card = f"/api/projects/{project.id}/management-plans"
    legacy = f"/api/packages/account-projects/{project.id}"
    selection = {"type": "Management Plan", "condition_number": 30, "plan_name": "Water Plan"}
    payload = TestPackageScenarios.get_payload(plan_name="Water Plan", condition_number=30)
    payload["name"] = "Incorrect client label"
    created = client.post(legacy, headers=headers, json=payload)
    assert created.status_code == 201
    assert created.json["name"] == "Water Plan"
    assert created.json["meta"]["main_condition"] == certificate[0]
    package_id = created.json["id"]
    session.add(InternalStaffDocument(package_id=package_id, type=InternalStaffDocumentType.LINK,
                                      name="Review notes", url="https://example.org/staff"))
    session.commit()

    staff_claims = TestJwtClaims.staff_admin_role
    factory_user_model(auth_guid=staff_claims["preferred_username"])
    staff_headers = factory_auth_header(jwt, staff_claims)
    staff_package = client.get(card, headers=staff_headers).json["groups"][0]["rows"][0]
    assert staff_package["internal_staff_documents"][0]["name"] == "Review notes"
    public_package = client.get(card, headers=headers).json["groups"][0]["rows"][0]
    assert "internal_staff_documents" not in public_package

    def unexpected_fetch(guid):
        pytest.fail("Retrying a committed create should only need Submit's database.")

    monkeypatch.setattr(ConditionApiClient, "get_project_conditions", unexpected_fetch)
    for url, body in [(legacy, payload), (card, selection)]:
        retry = client.post(url, headers=headers, json=body)
        assert retry.status_code == 200 and retry.json["id"] == package_id
        assert "internal_staff_documents" not in retry.json


def test_historical_display_name_only_matches_unique_requirement(client, session, jwt, certificate):
    """Use the package name when old snapshots omit the header, subject to source uniqueness."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    payload = TestPackageScenarios.get_payload(plan_name="Water Plan", condition_number=30)
    del payload["metadata"]["main_condition"]["plan_name"]
    original = PackageService.create_first_package(project.id, payload)
    selection = {"type": "Management Plan", "condition_number": 30, "plan_name": "Water Plan"}

    active, pending, _ = client.get(url, headers=headers).json["groups"]
    assert active["rows"][0]["id"] == original.id
    assert [(r["condition_number"], r["plan_name"]) for r in pending["rows"]] == [
        ("2", "Water Plan"), ("8", "Monitoring Terms"), ("30", "Aquatic Plan")]
    retry = client.post(url, headers=headers, json=selection)
    assert retry.status_code == 200 and retry.json["id"] == original.id

    certificate.append(condition(30, "water PLAN"))
    assert client.post(url, headers=headers, json=selection).status_code == 409
    assert client.get(url, headers=headers).json["groups"][1]["warnings"]


@pytest.mark.parametrize("mixed_snapshots", [False, True])
def test_duplicate_originals_are_ambiguous(client, session, jwt, certificate, mixed_snapshots):
    """Two old originals with the same identity cannot automatically resolve a start."""
    headers, project = setup_authenticated_proponent(session, jwt)
    url = f"/api/projects/{project.id}/management-plans"
    payload = TestPackageScenarios.get_payload(plan_name="Water Plan", condition_number=30)
    del payload["metadata"]["main_condition"]["plan_name"]
    first = PackageService.create_first_package(project.id, payload)
    if mixed_snapshots:
        payload = TestPackageScenarios.get_payload(plan_name="Water Plan", condition_number=30)
    second = PackageService.create_first_package(project.id, payload)
    active, pending, _ = client.get(url, headers=headers).json["groups"]
    assert {row["id"] for row in active["rows"]} == {first.id, second.id}
    assert not pending["started_plans"]
    assert pending["count"] == len(certificate) - 1
    assert any(str(first.id) in warning and str(second.id) in warning for warning in pending["warnings"])
    selection = {"type": "Management Plan", "condition_number": 30, "plan_name": "Water Plan"}
    assert client.post(url, headers=headers, json=selection).status_code == 409
