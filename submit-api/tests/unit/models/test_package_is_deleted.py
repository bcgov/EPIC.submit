"""Tests for the package soft delete flag."""
from submit_api.models.package import Package
from tests.utilities.factory_utils import factory_package_model


def test_new_package_is_not_deleted(session):
    """A new package starts as not deleted, with the database default applied."""
    package = factory_package_model()
    session.expire_all()

    assert Package.find_by_id(package.id).is_deleted is False
