"""A withdrawn package whose draft (the version the withdraw created) was deleted."""
from datetime import datetime, timezone
from http import HTTPStatus

import pytest

from submit_api.models.package import Package, PackageStatus
from submit_api.services.management_plan_requirements import PlanKey
from submit_api.services.package_service import PackageService
from submit_api.services.package_version_service import PackageVersionService
from submit_api.services.submission.submission_creator_factory import DocumentSubmissionCreator
from tests.utilities.factory_scenarios import TestPackageScenarios
from tests.utilities.factory_utils import setup_authenticated_proponent

pytestmark = pytest.mark.usefixtures("approved_package_scenarios")


def _start_plan(client, headers, account_project):
    """Create a Management Plan package (v1) through the API and return it."""
    response = client.post(
        f"/api/packages/account-projects/{account_project.id}",
        json=TestPackageScenarios.get_payload(),
        headers=headers,
    )
    assert response.status_code == HTTPStatus.CREATED
    return Package.find_by_id(response.json["id"])


def _withdraw_and_delete_draft(session, package):
    """Withdraw the package the way the withdraw endpoint does, then soft-delete the draft it created."""
    package.status = [PackageStatus.WITHDRAWN]
    package.submitted_on = datetime.now(timezone.utc)
    session.add(package)
    draft = PackageVersionService.create_new_package_version(package.id, session)
    draft.is_deleted = True
    session.add(draft)
    session.commit()
    return draft


def _new_version(client, headers, package):
    """Ask for a new version of the package through the API."""
    return client.post(
        f"/api/packages/{package.version.original_package_id}/versions",
        json={"package_id": package.id},
        headers=headers,
    )


def test_proponent_can_start_new_version_after_deleting_withdraw_draft(client, session, jwt):
    """The withdrawn package is the latest again, so the proponent can start a new version from it."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    withdrawn = _start_plan(client, headers, account_project)
    _withdraw_and_delete_draft(session, withdrawn)

    response = _new_version(client, headers, withdrawn)

    assert response.status_code == HTTPStatus.CREATED
    assert response.json["version"]["version"] == 3


def test_new_version_keeps_the_withdrawn_status(client, session, jwt):
    """Starting the new version does not recompute the withdrawn package's status from its sections."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    withdrawn = _start_plan(client, headers, account_project)
    _withdraw_and_delete_draft(session, withdrawn)

    response = _new_version(client, headers, withdrawn)

    assert response.status_code == HTTPStatus.CREATED
    session.expire_all()
    assert Package.find_by_id(withdrawn.id).status == [PackageStatus.WITHDRAWN]


def test_new_version_sections_link_to_the_withdrawn_version(client, session, jwt):
    """Sections of the new version find their previous version on v1, skipping the deleted v2."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    withdrawn = _start_plan(client, headers, account_project)
    _withdraw_and_delete_draft(session, withdrawn)
    new_package = Package.find_by_id(_new_version(client, headers, withdrawn).json["id"])
    item = new_package.items[0]

    previous_item = DocumentSubmissionCreator._find_previous_version_item(item.id)

    assert previous_item is not None
    assert previous_item.package_id == withdrawn.id
    assert previous_item.type_id == item.type_id


def test_new_version_of_a_deleted_package_returns_not_found(client, session, jwt):
    """A deleted package cannot be used to start a new version."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    withdrawn = _start_plan(client, headers, account_project)
    draft = _withdraw_and_delete_draft(session, withdrawn)

    response = _new_version(client, headers, draft)

    assert response.status_code == HTTPStatus.NOT_FOUND


def test_deleted_plan_is_not_reopened_by_start(client, session, jwt):
    """Starting a plan again does not hand back its deleted draft."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    draft = _start_plan(client, headers, account_project)
    key = PlanKey.from_package(draft)
    draft.is_deleted = True
    session.add(draft)
    session.commit()

    found = PackageService._find_started_plan(account_project.id, draft.type_id, key, allow_name_fallback=True)

    assert found is None
