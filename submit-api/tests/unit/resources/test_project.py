"""Test Project.

Test for project.
"""
import copy
from http import HTTPStatus

from faker import Faker

from submit_api import get_named_config
from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import (
    factory_account_model, factory_account_project_model, factory_auth_header, setup_authenticated_proponent,
    factory_document_submission_model, factory_item_model, factory_project_model, factory_project_report_model,
    factory_proponent_model, factory_report_package_model, factory_user_model)
from submit_api.models.package import PackageStatus
from submit_api.models.submission import SubmissionStatus
from submit_api.models.user import UserType

fake = Faker()


CONFIG = get_named_config("testing")

PROJECTS_URL = "/api/projects"


def test_get_project_by_id(client, session, jwt):
    """Test get project by id"""
    auth_guid = TestJwtClaims.staff_admin_role['preferred_username']
    factory_user_model(auth_guid=auth_guid)

    proponent_name = "Test Proponent Name"
    proponent_id = fake.random_int(min=1000, max=9999)
    factory_proponent_model(id=proponent_id, name=proponent_name, is_deleted=False)

    account = factory_account_model(proponent_id=proponent_id)
    project = factory_project_model(name="TestProject", proponent_id=proponent_id)
    account_project = factory_account_project_model(account_id=account.id, project_id=project.id)

    session.flush()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)

    response = client.get(
        f"{PROJECTS_URL}/{account_project.id}",
        headers=headers
    )

    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    assert data["id"] == account_project.id
    assert data["project"]["name"] == "TestProject"

    assert "proponent" in data["project"]
    assert data["project"]["proponent"] is not None
    assert data["project"]["proponent"]["name"] == proponent_name


def test_get_project_by_id_includes_project_report_on_report_package(client, session, jwt):
    """A report package in the project payload carries its nested project_report."""
    auth_guid = TestJwtClaims.staff_admin_role['preferred_username']
    factory_user_model(auth_guid=auth_guid)

    proponent_id = fake.random_int(min=1000, max=9999)
    factory_proponent_model(id=proponent_id, name="Report Proponent", is_deleted=False)
    account = factory_account_model(proponent_id=proponent_id)
    project = factory_project_model(name="ReportProject", proponent_id=proponent_id)
    account_project = factory_account_project_model(account_id=account.id, project_id=project.id)

    project_report = factory_project_report_model(
        project_id=project.id,
        condition_number="7",
        condition_subsection="2",
        display_name="Annual Report",
        frequency="Annually",
        phase="Construction",
    )
    report_package = factory_report_package_model(account_project, project_report)

    session.flush()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    response = client.get(f"{PROJECTS_URL}/{account_project.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    report_entry = next(
        (p for p in data["packages"] if p["id"] == report_package.id), None
    )
    assert report_entry is not None
    assert report_entry["project_report"] is not None
    assert report_entry["project_report"]["condition_number"] == "7"
    assert report_entry["project_report"]["condition_subsection"] == "2"
    assert report_entry["project_report"]["display_name"] == "Annual Report"
    assert report_entry["project_report"]["frequency"] == "Annually"
    assert report_entry["project_report"]["phase"] == "Construction"


def test_report_package_exposes_last_submitted_and_new_submission_status(client, session, jwt):
    """A submitted report package carries last_submitted_on and a New Submission status for staff."""
    auth_guid = TestJwtClaims.staff_admin_role['preferred_username']
    factory_user_model(auth_guid=auth_guid)

    proponent_id = fake.random_int(min=1000, max=9999)
    factory_proponent_model(id=proponent_id, name="Last Submitted Proponent", is_deleted=False)
    account = factory_account_model(proponent_id=proponent_id)
    project = factory_project_model(name="LastSubmittedProject", proponent_id=proponent_id)
    account_project = factory_account_project_model(account_id=account.id, project_id=project.id)

    project_report = factory_project_report_model(
        project_id=project.id,
        display_name="Compliance Self-Report",
        phase="Construction",
    )
    report_package = factory_report_package_model(account_project, project_report)

    # A submitted (unverified) report with an uploaded document.
    report_package.status = [PackageStatus.SUBMITTED.value]
    session.add(report_package)
    item = factory_item_model(package=report_package)
    factory_document_submission_model(
        item, created_by=auth_guid, status=SubmissionStatus.SUBMITTED)

    session.flush()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    response = client.get(f"{PROJECTS_URL}/{account_project.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    data = response.get_json()

    report_entry = next(
        (p for p in data["packages"] if p["id"] == report_package.id), None
    )
    assert report_entry is not None
    assert report_entry["last_submitted_on"] is not None
    assert PackageStatus.NEW_SUBMISSION.value in report_entry["status"]


def test_get_project_by_id_no_access(client, session, jwt):
    """Test project access with valid JWT but proponent does not have access."""
    claims = copy.deepcopy(TestJwtClaims.proponent_role.value)

    auth_guid = claims['preferred_username']
    factory_user_model(auth_guid=auth_guid, user_type=UserType.PROPONENT)

    account = factory_account_model()
    project = factory_project_model(name="TestProjectNoRoles", proponent_id=111222)
    account_project = factory_account_project_model(account_id=account.id, project_id=project.id)

    session.flush()
    headers = factory_auth_header(jwt=jwt, claims=claims)

    response = client.get(f"{PROJECTS_URL}/{account_project.id}", headers=headers)

    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_get_project_by_id_invalid_jwt(client):
    """Test project access with invalid JWT token."""
    invalid_token = "Bearer this.is.not.valid"

    response = client.get(
        f"{PROJECTS_URL}/1",
        headers={"Authorization": invalid_token}
    )

    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_get_projects_by_account(client, session, jwt):
    """Returns projects for the given account."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    print(account_project.id)
    response = client.get(
        f"{PROJECTS_URL}/accounts/{account_project.account_id}",
        headers=headers,
    )

    assert response.status_code == HTTPStatus.OK
    data = response.get_json()
    assert isinstance(data, list)
    print(account_project.id)
    print(response.get_json())
    assert any(p["id"] == account_project.id for p in data)


def test_get_projects_by_account_unauthorized(client, session):
    """Missing auth header returns 401."""
    response = client.get(f"{PROJECTS_URL}/accounts/1")

    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_bulk_add_projects(client, session, jwt):
    """Staff can bulk-add projects to an account."""
    auth_guid = TestJwtClaims.staff_admin_role["preferred_username"]
    factory_user_model(auth_guid=auth_guid)

    account = factory_account_model()
    project1 = factory_project_model(name="Bulk Project 1")
    project2 = factory_project_model(name="Bulk Project 2")

    payload = {"project_ids": [project1.id, project2.id]}
    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    response = client.post(
        f"{PROJECTS_URL}/accounts/{account.id}",
        json=payload,
        headers=headers,
    )

    assert response.status_code == HTTPStatus.CREATED
    data = response.get_json()
    assert isinstance(data, list)
    project_ids_in_response = [p["id"] for p in data]
    assert project1.id in project_ids_in_response
    assert project2.id in project_ids_in_response


def test_bulk_add_projects_unauthorized(client, session):
    """Missing auth header returns 401."""
    payload = {"project_ids": [1, 2]}
    response = client.post(
        f"{PROJECTS_URL}/accounts/1", json=payload
    )

    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_get_projects_by_proponent(client, session):
    """Returns a list of projects for the given proponent."""
    proponent = factory_proponent_model(id=fake.random_int(1000, 9999), name="Test Corp")
    project1 = factory_project_model(name="ProponentProj A", proponent_id=proponent.id)
    project2 = factory_project_model(name="ProponentProj B", proponent_id=proponent.id)

    response = client.get(f"{PROJECTS_URL}/proponents/{proponent.id}")

    assert response.status_code == HTTPStatus.OK
    data = response.get_json()
    assert isinstance(data, list)
    ids = [p["id"] for p in data]
    assert project1.id in ids
    assert project2.id in ids


def test_get_projects_by_user(client, session, jwt):
    """Returns projects associated with the given user."""
    headers, account_project = setup_authenticated_proponent(session, jwt)

    from submit_api.models import AccountUser
    account_user = AccountUser.query.filter_by(
        account_id=account_project.account_id
    ).first()

    response = client.get(
        f"{PROJECTS_URL}/users/{account_user.user_id}", headers=headers
    )

    assert response.status_code == HTTPStatus.OK
    data = response.get_json()
    assert isinstance(data, list)


def test_get_projects_by_user_unauthorized(client, session):
    """Missing auth header returns 401."""
    response = client.get(f"{PROJECTS_URL}/users/1")

    assert response.status_code == HTTPStatus.UNAUTHORIZED


def test_get_project_by_id_omits_archived_packages(client, session, jwt):
    """An archived package no longer appears in the project payload but stays in the database."""
    from datetime import datetime, timezone

    from submit_api.models.package import Package
    from tests.utilities.factory_utils import factory_package_model

    auth_guid = TestJwtClaims.staff_admin_role['preferred_username']
    factory_user_model(auth_guid=auth_guid)
    proponent_id = fake.random_int(min=1000, max=9999)
    factory_proponent_model(id=proponent_id, name="Archive Proponent", is_deleted=False)
    account = factory_account_model(proponent_id=proponent_id)
    project = factory_project_model(name="ArchiveProject", proponent_id=proponent_id)
    account_project = factory_account_project_model(account_id=account.id, project_id=project.id)
    visible = factory_package_model(account_project=account_project, name="Visible package")
    archived = factory_package_model(account_project=account_project, name="Archived package")
    archived.archived_on = datetime.now(timezone.utc)
    session.add(archived)
    session.commit()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    response = client.get(f"{PROJECTS_URL}/{account_project.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    package_ids = [package["id"] for package in response.get_json()["packages"]]
    assert visible.id in package_ids
    assert archived.id not in package_ids
    assert Package.find_by_id(archived.id) is not None


def test_get_project_by_id_includes_banner_fields_on_works(client, session, jwt):
    """Each account project work carries the archive flag and the work carries its awaiting phase."""
    from datetime import datetime, timezone

    from submit_api.models import AccountProjectWork
    from tests.utilities.factory_utils import (
        factory_package_model, factory_package_type, factory_track_phase, factory_track_work)

    auth_guid = TestJwtClaims.staff_admin_role['preferred_username']
    factory_user_model(auth_guid=auth_guid)
    proponent_id = fake.random_int(min=1000, max=9999)
    factory_proponent_model(id=proponent_id, name="Banner Proponent", is_deleted=False)
    account = factory_account_model(proponent_id=proponent_id)
    project = factory_project_model(name="BannerProject", proponent_id=proponent_id)
    account_project = factory_account_project_model(account_id=account.id, project_id=project.id)
    start_phase, end_phase = factory_track_phase(session), factory_track_phase(session, name="Readiness Decision")
    package_type = factory_package_type(
        session, name="Banner type", title="Banner", phases=[start_phase, end_phase])
    work = factory_track_work(session, project.id, phase_id=start_phase.id)
    apw = AccountProjectWork.get_or_create(account_project.id, work.id, session)
    package = factory_package_model(account_project=account_project, package_type_id=package_type.id)
    package.account_project_work_id = apw.id
    package.archived_on = datetime.now(timezone.utc)
    session.add(package)
    session.commit()

    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)
    response = client.get(f"{PROJECTS_URL}/{account_project.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    work_payload = response.get_json()["account_project_works"][0]
    assert work_payload["has_archived_packages"] is True
    assert work_payload["work"]["awaiting_phase_name"] == "Readiness Decision"
    assert work_payload["work"]["accepts_submissions"] is True
    assert work_payload["archived_phase_sort_orders"] == [end_phase.sort_order]
