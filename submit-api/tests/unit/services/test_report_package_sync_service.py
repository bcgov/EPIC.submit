"""Unit tests for ReportPackageSyncService."""
from unittest.mock import patch

import pytest
from faker import Faker

from submit_api.auth import jwt
from submit_api.enums.package_type import PackageTypeEnum
from submit_api.exceptions import ResourceNotFoundError
from submit_api.models.account_project_work import AccountProjectWork
from submit_api.models.queries.submitted_date import filter_by_submitted_date
from submit_api.models.submitted_document import SubmittedDocument, VirusScanResult
from submit_api.models.package import Package, PackageStatus
from submit_api.models.package_type import PackageType
from submit_api.models.project_report import ProjectReport
from submit_api.models.submission import Submission, SubmissionType
from submit_api.schemas.package import PackageSchema
from submit_api.services.report_package_sync_service import (
    ReportPackageSyncService,
    _compute_display_name,
    _flatten_reports,
    PROJECT_STATUS_NOTIFICATION,
)
from tests.utilities.factory_utils import (
    factory_account_model,
    factory_account_project_model,
    factory_project_with_proponent,
    factory_track_phase,
    factory_track_work,
    factory_user_model,
)

fake = Faker()


def _reports_payload(
    submission_id=141,
    title="General Wildlife Habitat Features Report",
    frequency="One Time",
):
    """Return a Condition API style reports payload with one obligation.

    The stable obligation identity is the submission ``id``, not the report id.
    """
    return [{
        "id": 101,
        "condition_number": 21,
        "report_type": "Monitoring/Technical Report",
        "submissions": [{
            "id": submission_id,
            "condition_subsection": None,
            "frequency": frequency,
            "management_plan": None,
            "phase": "Construction",
            "report_submission_type": None,
            "report_title": title,
            "timing": "Within 30 days of completion",
        }],
    }]


def _compliance_reports_payload(submission_id=201):
    """Return a Condition API payload for a Compliance Self-Report obligation.

    Mirrors the Condition API response shape. Every report type, including the
    Compliance Self-Report, is linked to a regular Report package.
    """
    return [{
        "id": 2,
        "condition_number": 9,
        "report_type": "Compliance Self-Report",
        "submissions": [{
            "id": submission_id,
            "condition_subsection": None,
            "frequency": "One Time",
            "management_plan": None,
            "phase": "Construction",
            "report_submission_type": None,
            "report_title": "",
            "timing": "",
        }],
    }]


def _setup_project(session):
    """Create a project with an account project and return (project, account_project)."""
    project = factory_project_with_proponent(epic_guid=fake.uuid4())
    account = factory_account_model(proponent_id=project.proponent_id)
    account_project = factory_account_project_model(account.id, project.id)
    session.flush()
    return project, account_project


# --------------------------------------------------------------------------- #
# display name + flatten
# --------------------------------------------------------------------------- #
def test_display_name_prefers_title():
    """Report title wins for the display name."""
    assert _compute_display_name("Title", "Monitoring Report", None) == "Title"


def test_display_name_uses_sub_type_for_status_notification():
    """A Project Status Notification without a title uses its sub-type."""
    name = _compute_display_name(None, PROJECT_STATUS_NOTIFICATION, "Primary Contact Notification")
    assert name == "Primary Contact Notification"


def test_flatten_skips_submissions_without_id(app):
    """Submissions with no id are skipped (the submission id is the key)."""
    reports = [{
        "id": 101,
        "condition_number": 1,
        "report_type": "X",
        "submissions": [{"phase": "A"}],
    }]
    assert _flatten_reports(reports) == []


def test_flatten_uses_submission_id_as_report_id(app):
    """The flattened record's report_id is the submission id, not the report id."""
    records = _flatten_reports(_reports_payload(submission_id=142))
    assert len(records) == 1
    assert records[0]["report_id"] == 142


@pytest.mark.parametrize("number,expected", [(21, "21"), ("21", "21"), ("A7", "A7"), (None, None)])
def test_flatten_stores_condition_number_as_text(app, number, expected):
    """Whole numbers and identifiers such as A7 are both stored as text."""
    payload = _reports_payload()
    payload[0]["condition_number"] = number
    assert _flatten_reports(payload)[0]["condition_number"] == expected


def test_flatten_renames_legacy_any_phase(app):
    """The pre-rename any-phase label is stored under its current name."""
    payload = _reports_payload()
    payload[0]["submissions"][0]["phase"] = "Phase-Agnostic (submittable at any point)"
    assert _flatten_reports(payload)[0]["phase"] == "Any Phase as Required"


# --------------------------------------------------------------------------- #
# reconcile: add + create package
# --------------------------------------------------------------------------- #
def test_reconcile_adds_obligation_and_creates_package(session):
    """A new obligation is inserted and an empty Report package is created, linked."""
    project, account_project = _setup_project(session)

    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=_reports_payload(),
    ):
        summary = ReportPackageSyncService.reconcile_project(project.id)

    assert summary["added"] == 1
    assert summary["created_packages"] == 1

    obligations = ProjectReport.get_by_project_id(project.id)
    assert len(obligations) == 1

    package = Package.get_by_project_report_id(obligations[0].id)
    assert package is not None
    assert package.account_project_id == account_project.id
    assert PackageStatus.NEW in package.status
    report_type = PackageType.find_by_name(PackageTypeEnum.REPORT.value)
    assert package.type_id == report_type.id


def test_reconcile_compliance_self_report_creates_report_package(session):
    """A Compliance Self-Report obligation is linked to a regular Report package."""
    project, _ = _setup_project(session)

    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=_compliance_reports_payload(),
    ):
        summary = ReportPackageSyncService.reconcile_project(project.id)

    assert summary["added"] == 1
    assert summary["created_packages"] == 1

    obligation = ProjectReport.get_by_project_id(project.id)[0]
    package = Package.get_by_project_report_id(obligation.id)
    assert package is not None

    report_type = PackageType.find_by_name(PackageTypeEnum.REPORT.value)
    assert report_type is not None
    assert package.type_id == report_type.id


def test_reconcile_is_idempotent(session):
    """Running reconcile twice with identical data creates nothing new."""
    project, _ = _setup_project(session)

    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=_reports_payload(),
    ):
        ReportPackageSyncService.reconcile_project(project.id)
        summary = ReportPackageSyncService.reconcile_project(project.id)

    assert summary["added"] == 0
    assert summary["updated"] == 1
    assert summary["created_packages"] == 0
    assert len(ProjectReport.get_by_project_id(project.id)) == 1


def test_reconcile_updates_existing_obligation_in_place(session):
    """A changed field on an existing obligation (same submission id) is updated."""
    project, _ = _setup_project(session)

    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=_reports_payload(submission_id=141, frequency="Annually"),
    ):
        ReportPackageSyncService.reconcile_project(project.id)

    obligation = ProjectReport.get_by_project_id(project.id)[0]
    package_before = Package.get_by_project_report_id(obligation.id)
    assert obligation.frequency == "Annually"

    # Same submission id (141), changed frequency + title.
    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=_reports_payload(
            submission_id=141, title="Updated Report Name", frequency="Quarterly"
        ),
    ):
        summary = ReportPackageSyncService.reconcile_project(project.id)

    assert summary["updated"] == 1
    assert summary["added"] == 0
    assert summary["created_packages"] == 0

    obligations = ProjectReport.get_by_project_id(project.id)
    assert len(obligations) == 1
    updated = obligations[0]
    assert updated.frequency == "Quarterly"
    assert updated.report_name == "Updated Report Name"
    assert updated.display_name == "Updated Report Name"

    # The linked package is unchanged (same package, same id).
    package_after = Package.get_by_project_report_id(updated.id)
    assert package_after.id == package_before.id


# --------------------------------------------------------------------------- #
# reconcile: removal
# --------------------------------------------------------------------------- #
def test_reconcile_removes_vanished_pristine_obligation(session):
    """An obligation no longer returned with a pristine package is deleted."""
    project, _ = _setup_project(session)

    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=_reports_payload(),
    ):
        ReportPackageSyncService.reconcile_project(project.id)

    # Now the obligation disappears from the approved response.
    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=[],
    ):
        summary = ReportPackageSyncService.reconcile_project(project.id)

    assert summary["removed"] == 1
    assert summary["kept"] == 0
    assert ProjectReport.get_by_project_id(project.id) == []


def test_reconcile_keeps_vanished_obligation_with_documents(session):
    """An obligation no longer returned but whose package has a document is kept."""
    project, _ = _setup_project(session)

    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=_reports_payload(),
    ):
        ReportPackageSyncService.reconcile_project(project.id)

    obligation = ProjectReport.get_by_project_id(project.id)[0]
    package = Package.get_by_project_report_id(obligation.id)

    # Attach a DOCUMENT submission to the package's first item.
    user = factory_user_model(session=session)
    item = package.items[0]
    submission = Submission(
        item_id=item.id,
        type=SubmissionType.DOCUMENT,
        created_by=user.auth_guid,
        active=True,
        deleted=False,
    )
    session.add(submission)
    session.flush()
    # A move can add a document after sync has already loaded an empty collection.
    assert not item.submissions

    with patch(
        "submit_api.services.report_package_sync_service.ConditionApiClient."
        "get_approved_reports_by_project",
        return_value=[],
    ):
        summary = ReportPackageSyncService.reconcile_project(project.id)

    assert summary["removed"] == 0
    assert summary["kept"] == 1
    assert len(ProjectReport.get_by_project_id(project.id)) == 1
    assert Package.get_by_project_report_id(obligation.id) is not None


# --------------------------------------------------------------------------- #
# reconcile: guard rails
# --------------------------------------------------------------------------- #
def test_reconcile_unknown_project_raises(session):
    """Reconciling an unknown project raises ResourceNotFoundError."""
    with pytest.raises(ResourceNotFoundError):
        ReportPackageSyncService.reconcile_project(999999)


def test_reconcile_project_without_account_project_raises(session):
    """A project with no account project cannot be synced."""
    project = factory_project_with_proponent(epic_guid=fake.uuid4())
    session.flush()
    with pytest.raises(ResourceNotFoundError):
        ReportPackageSyncService.reconcile_project(project.id)


def test_other_reports_card_preserves_group_identity_and_outstanding_documents(session):
    """The latest staff filing supplies the caption even if an older filing needs review."""
    from datetime import date

    from submit_api.models.report_submission_group import ReportSubmissionGroup
    from submit_api.models.submission import SubmissionStatus
    from submit_api.schemas.project import other_reports_summary
    from submit_api.services.package_service import PackageService

    _, ap = _setup_project(session)
    package = PackageService.create_report_package(session, ap.id)
    assert package.project_report_id is None
    assert other_reports_summary(package) is None

    user = factory_user_model(session=session)
    for day, eao in ((1, False), (2, True)):
        group = ReportSubmissionGroup(package_id=package.id, report_name="Annual report",
                                      condition_reference="14.3(b)", phase="Construction",
                                      submitted_on=date(2026, 1, day), submitted_by=user.auth_guid)
        session.add(group)
        session.flush()
        session.add(Submission(item_id=package.items[0].id, report_group_id=group.id,
                               type=SubmissionType.DOCUMENT, created_by=user.auth_guid,
                               status=SubmissionStatus.VERIFIED if eao else SubmissionStatus.SUBMITTED,
                               is_eao_uploaded=eao))
    session.flush()
    session.expire_all()
    assert len(package.report_groups) == 2
    assert other_reports_summary(package) == {
        "report_name": "Annual report", "submitted_on": "2026-01-02",
        "status": "UPLOADED_BY_EAO", "needs_verification": True,
    }

    latest = Submission.query.filter_by(report_group_id=package.report_groups[0].id).one()
    latest.submitted_document = SubmittedDocument(name="main.pdf", url="main.pdf", folder="reports")
    session.flush()
    assert PackageService._calculate_report_staff_card_statuses(package) == [PackageStatus.NEW_SUBMISSION.value]
    earlier = Submission.query.filter_by(report_group_id=package.report_groups[1].id).one()
    earlier.submitted_document = SubmittedDocument(name="support.pdf", url="support.pdf",
                                                   virus_scan_result=VirusScanResult.REJECTED.value)
    session.flush()
    assert other_reports_summary(package)["needs_verification"] is False
    assert PackageService._calculate_report_staff_card_statuses(package) == [PackageStatus.UPLOADED_BY_EAO.value]
    latest.is_eao_uploaded = False
    earlier.report_group_id = latest.report_group_id
    assert other_reports_summary(package)["status"] == "VERIFIED"
    latest.submitted_document.virus_scan_result = VirusScanResult.REJECTED.value
    assert other_reports_summary(package)["status"] == "SUBMITTED"


def test_other_reports_migration_leaves_existing_project_empty(session):
    """An existing project receives no package until its first upload."""
    from importlib import import_module

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    _, ap = _setup_project(session)
    migration = import_module("migrations.versions.e27cd1ba33cd_other_reports")
    with Operations.context(MigrationContext.configure(session.connection())):
        migration.downgrade()
        migration.upgrade()
    assert not Package.query.filter_by(account_project_id=ap.id, is_other_reports=True).count()


def test_reports_eligible_for_assigned_post_decision_work(session):
    """A post-decision work enables reports before the first approved condition arrives."""
    project, ap = _setup_project(session)
    project.has_approved_condition = False
    phase = factory_track_phase(session, name="Post Decision")
    work = factory_track_work(session, project.id, phase_id=phase.id)
    ap.account_project_works.append(AccountProjectWork(work=work))
    session.flush()
    assert ap.is_post_decision


def test_entity_files_one_group_and_can_retry(session, monkeypatch):
    """Primary and supporting documents keep their identity when the same POST is retried."""
    from contextlib import contextmanager
    from unittest.mock import Mock
    from uuid import uuid4

    from submit_api.enums.role import RoleEnum
    from submit_api.models.user import UserType
    from submit_api.services import other_report_service as filing

    _, ap = _setup_project(session)
    user = factory_user_model(user_type=UserType.PROPONENT, session=session)
    role = Mock(account_project_id=ap.id)
    role.role.role_name = RoleEnum.SUBMISSION_ADMIN.value
    monkeypatch.setattr(filing.User, "get_by_guid", lambda _: Mock(type=user.type, account_user=Mock(roles=[role])))
    monkeypatch.setattr(filing.TokenInfo, "get_username", lambda: user.auth_guid)
    monkeypatch.setattr(filing.ConditionApiClient, "get_report_phases", lambda: ["Operations"])
    prefix = f"submissions/other-reports/{ap.id}"
    data = filing.OtherReportSchema().load({
        "request_id": str(uuid4()), "phase": "Operations", "condition_reference": "14.3(b)",
        "report_name": "Annual report", "primary": [{"name": "report.pdf", "url": f"{prefix}/reports/report.pdf"}],
        "supporting": [{"name": "data.xlsx", "url": f"{prefix}/report_supporting_documents/data.xlsx"}],
    })
    ap.project.has_approved_condition = False
    with pytest.raises(filing.PermissionDeniedError, match="post-decision"):
        filing.file_other_report(ap.id, data)
    ap.project.has_approved_condition = True
    assert filing.get_other_reports(ap.id) is None
    # An invalid supporting file must roll back the main file and group as well.

    @contextmanager
    def filing_transaction():
        savepoint = session.begin_nested()
        try:
            yield session
            savepoint.commit()
        except filing.BadRequestError:
            savepoint.rollback()
            raise

    monkeypatch.setattr(filing, "session_scope", filing_transaction)
    invalid = {**data, "request_id": uuid4(), "supporting": [{"name": "x.exe", "url": "invalid"}]}
    with pytest.raises(filing.BadRequestError, match="Invalid file type"):
        filing.file_other_report(ap.id, invalid)
    assert filing.get_other_reports(ap.id) is None
    with pytest.raises(filing.BadRequestError, match="Invalid file type"):
        filing.file_other_report(ap.id, {**data, "primary": [{"name": "ok.pdf", "url": f"{prefix}/reports/x.exe"}]})
    group_id = filing.file_other_report(ap.id, data)
    package = filing.get_other_reports(ap.id)
    day = package.report_groups[0].submitted_on.isoformat()
    assert filter_by_submitted_date(Package.query.filter_by(id=package.id), day, day).one() == package
    phase_lookup = Mock(side_effect=AssertionError("A committed retry must not call Conditions"))
    monkeypatch.setattr(filing.ConditionApiClient, "get_report_phases", phase_lookup)
    assert filing.file_other_report(ap.id, data) == group_id
    for changed in ({"report_name": "Different"}, {"phase": "Closure"}, {"frequency": "Weekly"},
                    {"condition_reference": "12"}, {"supporting": []}):
        with pytest.raises(filing.ResourceExistsError, match="already saved"):
            filing.file_other_report(ap.id, {**data, **changed})
    phase_lookup.assert_not_called()
    monkeypatch.setattr(filing.ConditionApiClient, "get_report_phases", lambda: ["Operations"])
    docs = Submission.query.filter_by(report_group_id=group_id).order_by(Submission.sort_order).all()
    assert [doc.submitted_document.name for doc in docs] == ["report.pdf", "data.xlsx"]
    payload = PackageSchema().dump(package)
    files = payload["items"][0]["submissions"]
    assert len(files) == 2
    assert {file["report_group_id"] for file in files} == {payload["report_groups"][0]["id"]}
    assert all(doc.created_by == user.auth_guid and doc.status.value == "SUBMITTED" for doc in docs)
    assert filing.ReportSubmissionGroup.query.filter_by(package_id=package.id).count() == 1
    assert Submission.query.filter_by(item_id=package.items[0].id).count() == 2
    role.account_project_id += 1
    with pytest.raises(filing.PermissionDeniedError):
        filing.file_other_report(ap.id, data)
    with pytest.raises(filing.PermissionDeniedError):
        filing.get_other_reports(ap.id)
    role.account_project_id = ap.id
    role.role.role_name = RoleEnum.SPECIFIC_SUBMISSION_CONTRIBUTOR.value
    with pytest.raises(filing.PermissionDeniedError):
        filing.file_other_report(ap.id, data)
    with pytest.raises(filing.PermissionDeniedError):
        filing.get_other_reports(ap.id)
    staff = Mock(type=UserType.STAFF)
    monkeypatch.setattr(filing.User, "get_by_guid", lambda _: staff)
    monkeypatch.setattr(jwt, "contains_role", lambda roles: False)
    with pytest.raises(filing.PermissionDeniedError):
        filing.get_other_reports(ap.id)
    with pytest.raises(filing.PermissionDeniedError):
        filing.move_other_report(ap.id, group_id, package.id)
    monkeypatch.setattr(jwt, "contains_role", lambda roles: True)
    assert filing.get_other_reports(ap.id) == package
    monkeypatch.setattr(filing.PackageAccessControl, "has_report_eao_upload_role", lambda: False)
    with pytest.raises(filing.PermissionDeniedError):
        filing.file_other_report(ap.id, data)
    with pytest.raises(filing.PermissionDeniedError):
        filing.move_other_report(ap.id, group_id, package.id)


def test_report_phases_use_authenticated_conditions_lookup(app, monkeypatch):
    """Preserve the order and active values returned by the Conditions API."""
    from unittest.mock import Mock

    from submit_api.services import condition_api_client as client

    monkeypatch.setitem(app.config, "CONDITION_API_BASE_URL", "https://conditions.test")
    monkeypatch.setattr(client.KeycloakTokenService, "get_service_account_token", lambda: "test-token")
    response = Mock()
    response.json.return_value = {"phases": ["Operations", "Closure"]}
    get = Mock(return_value=response)
    monkeypatch.setattr(client.requests, "get", get)
    assert client.ConditionApiClient.get_report_phases() == ["Operations", "Closure"]
    get.assert_called_once_with("https://conditions.test/api/reports/phases", timeout=30,
                                headers={"Authorization": "Bearer test-token"})


def test_simultaneous_first_filings_share_package(app, db, monkeypatch, request):
    """Independent PostgreSQL transactions keep both filings in the same package."""
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from uuid import uuid4

    from sqlalchemy.orm import scoped_session, sessionmaker

    from submit_api.services import other_report_service as filing

    sessions = scoped_session(sessionmaker(bind=db.engine))
    monkeypatch.setattr(db, "session", sessions)
    project_model, project = _setup_project(sessions)
    user = factory_user_model(session=sessions)
    project_id, username = project.id, user.auth_guid
    sessions.commit()

    def cleanup():
        # Both connections committed, so the usual test transaction cannot roll these rows back.
        from submit_api.models.account import Account
        from submit_api.models.proponent import Proponent

        docs = [doc.submitted_document_id for doc in Submission.query.filter_by(created_by=username)]
        account = sessions.get(Account, project.account_id)
        proponent = sessions.get(Proponent, project_model.proponent_id)
        sessions.delete(account)
        sessions.flush()
        sessions.delete(project_model)
        sessions.flush()
        sessions.delete(proponent)
        sessions.delete(user)
        SubmittedDocument.query.filter(SubmittedDocument.id.in_(docs)).delete(synchronize_session=False)
        sessions.commit()
        sessions.remove()

    request.addfinalizer(cleanup)
    monkeypatch.setattr(filing, "_require_access", lambda *args, **kwargs: None)
    monkeypatch.setattr(filing.TokenInfo, "get_username", lambda: username)
    ready = Barrier(2)

    def phases():
        ready.wait(timeout=10)
        return ["Construction"]

    monkeypatch.setattr(filing.ConditionApiClient, "get_report_phases", phases)

    def upload(name):
        with app.app_context():
            return filing.file_other_report(project_id, {
                "request_id": uuid4(), "report_name": name, "condition_reference": "14",
                "phase": "Construction", "frequency": None, "supporting": [],
                "primary": [{"name": name, "url": f"submissions/other-reports/{project_id}/reports/{name}"}],
            })

    with ThreadPoolExecutor(max_workers=2) as pool:
        ids = list(pool.map(upload, ["first.pdf", "second.pdf"]))
    package = Package.query.filter_by(account_project_id=project_id, is_other_reports=True).one()
    assert len(set(ids)) == 2
    assert {group.id for group in package.report_groups} == set(ids)
    for group in package.report_groups:
        doc = Submission.query.filter_by(report_group_id=group.id).one()
        assert doc.submitted_document.name == group.report_name


def test_staff_files_verifies_and_moves_only_selected_report(session, monkeypatch):
    """Same-title filings move independently, preserving the document records and received dates."""
    from contextlib import contextmanager
    from datetime import date, timedelta
    from uuid import uuid4

    from submit_api.models.submission import SubmissionStatus
    from submit_api.models.user import UserType
    from submit_api.schemas.project import other_reports_summary
    from submit_api.models.activity_log import ActivityLog
    from submit_api.services import other_report_service as service
    from submit_api.services.submission import SubmissionService

    project, ap = _setup_project(session)
    _, other_project = _setup_project(session)
    staff = factory_user_model(user_type=UserType.STAFF, session=session)
    monkeypatch.setattr(service.TokenInfo, "get_username", lambda: staff.auth_guid)
    monkeypatch.setattr(jwt, "contains_role", lambda roles: True)
    monkeypatch.setattr(service.ConditionApiClient, "get_report_phases", lambda: ["Construction"])

    @contextmanager
    def transaction():
        savepoint = session.begin_nested()
        try:
            yield session
            savepoint.commit()
        except (service.BadRequestError, service.ResourceExistsError, ResourceNotFoundError):
            savepoint.rollback()
            raise

    monkeypatch.setattr(service, "session_scope", transaction)
    base = f"submissions/other-reports/{ap.id}"
    received = date(2024, 3, 1)
    data = {
        "request_id": uuid4(), "report_name": "Dust report", "condition_reference": "14.3(b)",
        "phase": "Construction", "frequency": None,
        "primary": [{"name": "main.pdf", "url": f"{base}/reports/main.pdf"}],
        "supporting": [{"name": "data.xlsx", "url": f"{base}/report_supporting_documents/data.xlsx"}],
    }
    with pytest.raises(service.BadRequestError, match="Please enter"):
        service.file_other_report(ap.id, data)
    with pytest.raises(service.BadRequestError, match="future"):
        service.file_other_report(ap.id, {**data, "received_date": date.today() + timedelta(days=2)})
    first = service.file_other_report(ap.id, {**data, "received_date": received})
    source = service.get_other_reports(ap.id)
    documents = Submission.query.filter_by(report_group_id=first).all()
    identities = [(doc.id, doc.submitted_document_id, doc.created_by, doc.created_date) for doc in documents]
    assert len(documents) == 2
    with pytest.raises(service.BadRequestError):
        SubmissionService.validate_other_report_verification(documents[0], SubmissionStatus.VERIFIED.value)
    assert all(doc.received_date == received and doc.is_eao_uploaded for doc in documents)
    assert other_reports_summary(source)["status"] == "UPLOADED_BY_EAO"
    assert not other_reports_summary(source)["needs_verification"]

    with monkeypatch.context() as entity:
        entity.setattr(service, "_require_access", lambda *args, **kwargs: False)
        with pytest.raises(service.BadRequestError):
            service.file_other_report(ap.id, {**data, "received_date": received})
        second = service.file_other_report(ap.id, {**data, "request_id": uuid4()})
        with pytest.raises(service.PermissionDeniedError):
            service.move_other_report(ap.id, second, source.id)
    session.expire_all()
    assert other_reports_summary(source)["needs_verification"]
    entity_docs = Submission.query.filter_by(report_group_id=second).all()
    SubmissionService.update_submission_status(entity_docs[0].id, SubmissionStatus.VERIFIED.value)
    assert entity_docs[0].status == SubmissionStatus.VERIFIED
    assert other_reports_summary(source)["needs_verification"]

    obligation = ProjectReport(project_id=project.id, report_id=9001, report_name="Official dust report")
    session.add(obligation)
    session.flush()
    destination = service.PackageService.create_report_package(session, ap.id, obligation)
    foreign = service.PackageService.create_report_package(session, other_project.id)
    with pytest.raises(service.BadRequestError):
        service.move_other_report(ap.id, first, foreign.id)
    with pytest.raises(service.BadRequestError):
        service.move_other_report(ap.id, first, source.id)
    destination.archived_on = documents[0].created_date
    with pytest.raises(service.ResourceExistsError, match="archived"):
        service.move_other_report(ap.id, first, destination.id)
    destination.archived_on = None
    service.move_other_report(ap.id, first, destination.id)
    log = ActivityLog.query.filter_by(entity_id=destination.id, action="Submission moved from Other Reports").one()
    assert log.actor_id == service.TokenInfo.get_username()
    assert log.note == "Dust report (2 documents) moved from Other Reports & Recurring Submissions."
    assert service.ReportSubmissionGroup.query.filter_by(id=first).first() is None
    for doc_id, file_id, creator, created in identities:
        moved = session.get(Submission, doc_id)
        assert moved.item_id == destination.items[0].id and moved.report_group_id is None
        assert (moved.submitted_document_id, moved.created_by, moved.created_date) == (file_id, creator, created)
        assert moved.received_date == received and moved.is_eao_uploaded
    assert [group.id for group in source.report_groups] == [second]
    with pytest.raises(ResourceNotFoundError):
        service.move_other_report(ap.id, first, destination.id)
    service.move_other_report(ap.id, second, destination.id)
    assert other_reports_summary(source) is None
    assert source.submitted_on is None
    assert session.get(Submission, entity_docs[0].id).status == SubmissionStatus.VERIFIED
