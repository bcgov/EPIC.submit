"""Integration test for the migration that moves package type phases into package_type_phase_mapping."""
from flask_migrate import downgrade, upgrade
from sqlalchemy import text

PREVIOUS_REVISION = 'e1a2b3c4d5f6'
PHASE_IDS = (910001, 910002, 910003)
PACKAGE_TYPE_NAMES = ('Migration range', 'Migration single', 'Migration phase-less')


def _insert_phases(connection):
    """Insert three phases of one work type."""
    for phase_id in PHASE_IDS:
        connection.execute(text(
            "INSERT INTO track_phases (id, name, work_type_id, legislated, enable_submit, is_active, is_deleted, "
            "created_date) VALUES (:id, :name, 1, false, true, true, false, now())"
        ), {'id': phase_id, 'name': f'Migration phase {phase_id}'})


def _insert_package_types(connection):
    """Insert a range, a single-phase and a phase-less package type in the old column layout."""
    rows = (
        (PACKAGE_TYPE_NAMES[0], PHASE_IDS[0], PHASE_IDS[2]),
        (PACKAGE_TYPE_NAMES[1], PHASE_IDS[1], PHASE_IDS[1]),
        (PACKAGE_TYPE_NAMES[2], None, None),
    )
    for name, start_phase_id, end_phase_id in rows:
        connection.execute(text(
            "INSERT INTO package_types (name, title, versioning_enabled, mandatory, start_phase_id, end_phase_id, "
            "created_date) VALUES (:name, :name, true, false, :start_id, :end_id, now())"
        ), {'name': name, 'start_id': start_phase_id, 'end_id': end_phase_id})


def _mapping_rows(connection):
    """Return (package type name, phase id, is_start, is_end) rows for the test package types."""
    result = connection.execute(text(
        "SELECT pt.name, m.phase_id, m.is_start, m.is_end FROM package_type_phase_mapping m "
        "JOIN package_types pt ON pt.id = m.package_type_id WHERE pt.name IN :names ORDER BY pt.name, m.phase_id"
    ).bindparams(names=tuple(PACKAGE_TYPE_NAMES)))
    return [tuple(row) for row in result]


def _clean_up(connection):
    """Remove the rows the test inserted."""
    connection.execute(text(
        "DELETE FROM package_type_phase_mapping WHERE package_type_id IN "
        "(SELECT id FROM package_types WHERE name IN :names)").bindparams(names=tuple(PACKAGE_TYPE_NAMES)))
    connection.execute(text("DELETE FROM package_types WHERE name IN :names").bindparams(
        names=tuple(PACKAGE_TYPE_NAMES)))
    connection.execute(text("DELETE FROM track_phases WHERE id IN :ids").bindparams(ids=PHASE_IDS))


def test_upgrade_backfills_the_mapping_and_downgrade_restores_the_columns(app, db):
    """Start and end columns become mapping rows, and a downgrade writes them back."""
    with app.app_context():
        downgrade(revision=PREVIOUS_REVISION)
        try:
            with db.engine.begin() as connection:
                _insert_phases(connection)
                _insert_package_types(connection)

            upgrade()

            with db.engine.begin() as connection:
                assert _mapping_rows(connection) == [
                    ('Migration range', PHASE_IDS[0], True, False),
                    ('Migration range', PHASE_IDS[2], False, True),
                    ('Migration single', PHASE_IDS[1], True, True),
                ]

            downgrade(revision=PREVIOUS_REVISION)

            with db.engine.begin() as connection:
                restored = connection.execute(text(
                    "SELECT name, start_phase_id, end_phase_id FROM package_types WHERE name IN :names ORDER BY name"
                ).bindparams(names=tuple(PACKAGE_TYPE_NAMES)))
                assert [tuple(row) for row in restored] == [
                    ('Migration phase-less', None, None),
                    ('Migration range', PHASE_IDS[0], PHASE_IDS[2]),
                    ('Migration single', PHASE_IDS[1], PHASE_IDS[1]),
                ]
        finally:
            upgrade()
            with db.engine.begin() as connection:
                _clean_up(connection)
