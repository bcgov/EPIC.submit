"""Exercise the Provide data migration against isolated PostgreSQL tables."""
from importlib import import_module

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text


def test_convert_only_legacy_mp_and_iem_purposes(session):
    """Include historical records and preserve other packages, purposes and attributes."""
    migration = import_module('migrations.versions.ab78d902c341_normalize_provide_purpose')
    connection = session.connection()
    connection.execute(text("""
        CREATE TEMP TABLE package_types (id int, name text) ON COMMIT DROP;
        CREATE TEMP TABLE packages (id int, type_id int) ON COMMIT DROP;
        CREATE TEMP TABLE package_metadata (package_id int, json json) ON COMMIT DROP;
        INSERT INTO package_types VALUES (1, 'Management Plan'), (2, 'IEM'), (3, 'Report');
        INSERT INTO packages VALUES (1, 1), (2, 1), (3, 2), (4, 3), (5, 2), (6, 1);
        INSERT INTO package_metadata
        SELECT id, json_build_object('main_condition', json_build_object('condition_attributes',
            json_build_object('submitted_to_eao_for', CASE WHEN id = 5 THEN 'Approval' ELSE 'N/A' END,
                              'milestone', 'N/A', 'time', 'N/A')))
        FROM packages WHERE id < 6;
        INSERT INTO package_metadata VALUES (6, '{}');
    """))
    with Operations.context(MigrationContext.configure(connection)):
        migration.upgrade()
        migration.upgrade()
    rows = connection.execute(text('SELECT json FROM package_metadata ORDER BY package_id')).scalars().all()
    assert rows[-1] == {}
    for row, purpose in zip(rows[:-1], ['Provide', 'Provide', 'Provide', 'N/A', 'Approval'], strict=True):
        assert row['main_condition']['condition_attributes'] == {
            'submitted_to_eao_for': purpose, 'milestone': 'N/A', 'time': 'N/A',
        }
