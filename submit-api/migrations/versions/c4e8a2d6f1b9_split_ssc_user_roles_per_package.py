"""Split specific-submission collaborator user_roles into one row per package

A SPECIFIC_SUBMISSION_CONTRIBUTOR row used to hold every assigned package in one
original_package_ids array, so all its packages shared one access_start/access_end.
Rows are now one per package, filed under the package's own account project, so each
package keeps its own access dates (SUBMIT-988).

Rows holding several packages, or a package from another project, are replaced by one
row per package that copy the original's role, active flag and dates. Duplicate active
access to the same package keeps the earliest access_start. Packages that no longer
exist are dropped.

Revision ID: c4e8a2d6f1b9
Revises: c4e8a1f2b3d5
Create Date: 2026-12-03 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c4e8a2d6f1b9'
down_revision = 'c4e8a1f2b3d5'
branch_labels = None
depends_on = None

COLUMNS = (
    'account_user_id, role_id, account_project_id, package_ids, original_package_ids, active, '
    'access_start, access_end, created_date, updated_date, created_by, updated_by'
)


def upgrade():
    """Split multi-package and cross-project collaborator rows into one row per package."""
    conn = op.get_bind()

    # Collaborator-specific rows that need splitting.
    conn.execute(sa.text("""
        CREATE TEMP TABLE ssc_targets ON COMMIT DROP AS
        SELECT ur.*
        FROM user_roles ur
        JOIN roles r ON r.id = ur.role_id
        WHERE r.role_name = 'SPECIFIC_SUBMISSION_CONTRIBUTOR'
          AND (
            cardinality(ur.original_package_ids) > 1
            OR EXISTS (
              SELECT 1 FROM packages p
              WHERE p.id = ur.original_package_ids[1]
                AND p.account_project_id IS DISTINCT FROM ur.account_project_id
            )
          )
    """))

    # One candidate row per (target row, package), filed under the package's own project.
    conn.execute(sa.text("""
        CREATE TEMP TABLE ssc_split ON COMMIT DROP AS
        SELECT t.account_user_id, t.role_id, p.account_project_id, NULL::integer[] AS package_ids,
               ARRAY[pkg.pid] AS original_package_ids, pkg.pid, t.active, t.access_start, t.access_end,
               t.created_date, t.updated_date, t.created_by, t.updated_by
        FROM ssc_targets t
        CROSS JOIN LATERAL unnest(t.original_package_ids) AS pkg(pid)
        JOIN packages p ON p.id = pkg.pid
    """))

    missing = conn.execute(sa.text("""
        SELECT count(*)
        FROM ssc_targets t
        CROSS JOIN LATERAL unnest(t.original_package_ids) AS pkg(pid)
        LEFT JOIN packages p ON p.id = pkg.pid
        WHERE p.id IS NULL
    """)).scalar()
    if missing:
        print(f'SUBMIT-988: dropped {missing} collaborator package assignment(s) to missing packages')

    # Active access: one row per (user, role, package), earliest start, unless an untouched
    # active row already covers it.
    conn.execute(sa.text(f"""
        INSERT INTO user_roles ({COLUMNS})
        SELECT DISTINCT ON (s.account_user_id, s.role_id, s.pid) {COLUMNS}
        FROM ssc_split s
        WHERE s.active
          AND NOT EXISTS (
            SELECT 1 FROM user_roles ur
            WHERE ur.active
              AND ur.account_user_id = s.account_user_id
              AND ur.role_id = s.role_id
              AND ur.original_package_ids = s.original_package_ids
              AND ur.id NOT IN (SELECT id FROM ssc_targets)
          )
        ORDER BY s.account_user_id, s.role_id, s.pid, s.access_start
    """))

    # History: one row per (user, role, package, period).
    conn.execute(sa.text(f"""
        INSERT INTO user_roles ({COLUMNS})
        SELECT DISTINCT ON (s.account_user_id, s.role_id, s.pid, s.access_start, s.access_end) {COLUMNS}
        FROM ssc_split s
        WHERE NOT s.active
        ORDER BY s.account_user_id, s.role_id, s.pid, s.access_start, s.access_end
    """))

    conn.execute(sa.text('DELETE FROM user_roles WHERE id IN (SELECT id FROM ssc_targets)'))


def downgrade():
    """No-op: the split grants the same access, and merging back would lose per-package dates."""
