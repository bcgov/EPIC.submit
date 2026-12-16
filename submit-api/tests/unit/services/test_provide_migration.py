"""Check the Provide migration on real package metadata."""
from importlib import import_module

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations

from submit_api.enums.package_type import PackageTypeId
from tests.utilities.factory_utils import factory_package_model


@pytest.mark.parametrize('kind, purpose, expected', [
    (PackageTypeId.MANAGEMENT_PLAN, 'N/A', 'Provide'),
    (PackageTypeId.IEM, 'N/A', 'Provide'),
    (PackageTypeId.IEM, 'Review', 'Review'),
])
def test_provide_migration(session, kind, purpose, expected):
    """Only the submission purpose should change."""
    package = factory_package_model(package_type_id=kind.value, submitted_to_eao_for=purpose)
    attributes = package.meta.json['main_condition']['condition_attributes']

    migration = import_module('migrations.versions.ab78d902c341_normalize_provide_purpose')
    with Operations.context(MigrationContext.configure(session.connection())):
        migration.upgrade()
    session.expire_all()

    saved = package.meta.json['main_condition']['condition_attributes']
    assert saved == {**attributes, 'submitted_to_eao_for': expected}
