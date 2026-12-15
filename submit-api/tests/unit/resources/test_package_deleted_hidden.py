"""Deleted packages are hidden from every read path."""
from http import HTTPStatus

from submit_api.models.package import Package, PackageStatus
from submit_api.services.package_version_service import PackageVersionService
from tests.utilities.factory_utils import factory_item_model, factory_package_of_type, setup_authenticated_proponent


def _delete(session, package):
    """Mark the package as deleted and persist it."""
    package.is_deleted = True
    session.add(package)
    session.commit()


def test_get_deleted_package_returns_not_found(client, session, jwt):
    """A deleted package cannot be opened by URL."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project)
    _delete(session, package)

    response = client.get(f"/api/packages/{package.id}", headers=headers)

    assert response.status_code == HTTPStatus.NOT_FOUND


def test_deleted_package_not_on_project_page(client, session, jwt):
    """The project page leaves out a deleted package and keeps its siblings."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    deleted = factory_package_of_type(account_project, name="Deleted Draft Package")
    kept = factory_package_of_type(account_project, name="Kept Draft Package")
    _delete(session, deleted)

    response = client.get(f"/api/projects/{account_project.id}", headers=headers)

    assert response.status_code == HTTPStatus.OK
    package_ids = {package["id"] for package in response.json["packages"]}
    assert kept.id in package_ids
    assert deleted.id not in package_ids


def test_deleted_package_does_not_block_mandatory_creation(session, jwt):
    """A deleted package no longer counts as existing, so the phase sync can create it again."""
    _, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project)
    _delete(session, package)

    assert Package.exists_for_account_project_and_type(account_project.id, package.type_id) is False


def test_deleting_v2_keeps_withdrawn_v1_listed(client, session, jwt):
    """Deleting the draft a withdraw created leaves the withdrawn version on the project page."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    name = "Withdrawn Additional Information"
    v1 = factory_package_of_type(account_project, name=name, status=[PackageStatus.WITHDRAWN.value])
    v2 = factory_package_of_type(account_project, name=name, original_package_id=v1.id, version=2)
    _delete(session, v2)

    project = client.get(f"/api/projects/{account_project.id}", headers=headers)
    versions = client.get(f"/api/packages/{v1.id}/versions", headers=headers)

    package_ids = {package["id"] for package in project.json["packages"]}
    assert v1.id in package_ids
    assert v2.id not in package_ids
    assert [version["version"] for version in versions.json] == [1]


def test_latest_account_project_packages_skip_deleted_version(session, jwt):
    """The latest-version query falls back to the newest version that is not deleted."""
    _, account_project = setup_authenticated_proponent(session, jwt)
    name = "Withdrawn Additional Information"
    v1 = factory_package_of_type(account_project, name=name, status=[PackageStatus.WITHDRAWN.value])
    v2 = factory_package_of_type(account_project, name=name, original_package_id=v1.id, version=2)
    _delete(session, v2)

    from submit_api.models.queries.package import PackageQueries  # pylint: disable=import-outside-toplevel
    result = PackageQueries.get_latest_account_project_packages(account_project.account_id)

    package_ids = {package["id"] for row in result for package in row["account_packages"]}
    assert v1.id in package_ids
    assert v2.id not in package_ids


def test_item_of_deleted_package_returns_not_found(client, session, jwt):
    """Sections and documents of a deleted package are not reachable."""
    headers, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project)
    item = factory_item_model(package=package)
    _delete(session, package)

    response = client.get(f"/api/items/{item.id}", headers=headers)

    assert response.status_code == HTTPStatus.NOT_FOUND


def test_package_service_get_by_id_skips_deleted(session, jwt):
    """The package loader used by the services returns nothing for a deleted package."""
    _, account_project = setup_authenticated_proponent(session, jwt)
    package = factory_package_of_type(account_project)
    _delete(session, package)

    assert Package.get_package_by_id_with_items(package.id) is None


def test_latest_packages_by_original_ids_skip_deleted_version(session, jwt):
    """Invites resolve a lineage to its newest version that is not deleted."""
    _, account_project = setup_authenticated_proponent(session, jwt)
    name = "Withdrawn Additional Information"
    v1 = factory_package_of_type(account_project, name=name, status=[PackageStatus.WITHDRAWN.value])
    v2 = factory_package_of_type(account_project, name=name, original_package_id=v1.id, version=2)
    _delete(session, v2)

    latest = Package.get_all_latest_packages_by_original_package_ids([v1.id])

    assert [package.id for package in latest] == [v1.id]


def _withdrawn_v1_with_deleted_v2(session, jwt):
    """Build a withdrawn v1 whose v2 draft was deleted."""
    _, account_project = setup_authenticated_proponent(session, jwt)
    name = "Withdrawn Additional Information"
    v1 = factory_package_of_type(account_project, name=name, status=[PackageStatus.WITHDRAWN.value])
    v2 = factory_package_of_type(account_project, name=name, original_package_id=v1.id, version=2)
    _delete(session, v2)
    return v1


def test_deleted_v2_does_not_count_as_latest_version(session, jwt):
    """Once v2 is deleted, the withdrawn v1 is the latest version again."""
    v1 = _withdrawn_v1_with_deleted_v2(session, jwt)

    assert v1.is_latest_version is True


def test_new_version_after_deleted_v2_skips_its_number(session, jwt):
    """A new version can be made from v1 after v2 is deleted; it takes number 3, keeping v2's row."""
    v1 = _withdrawn_v1_with_deleted_v2(session, jwt)

    new_package = PackageVersionService.create_new_package_version(v1.id, session)
    session.commit()

    assert new_package.version.version == 3
    assert new_package.version.original_package_id == v1.id
