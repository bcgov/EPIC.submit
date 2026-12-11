"""Other Reports packages and their submission groups."""
from alembic import op
import sqlalchemy as sa


revision = "e27cd1ba33cd"
down_revision = "c4e8a1f2b3d5"
branch_labels = None
depends_on = None


def upgrade():
    """Provision the singleton for existing account projects, including those without obligations."""
    op.add_column("packages", sa.Column("is_other_reports", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_index("uq_other_reports_project", "packages", ["account_project_id"],
                    unique=True, postgresql_where=sa.text("is_other_reports"))
    op.create_table(
        "report_submission_groups",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("package_id", sa.Integer(), sa.ForeignKey("packages.id", ondelete="CASCADE"), nullable=False),
        sa.Column("request_id", sa.String(36)),
        sa.UniqueConstraint("package_id", "request_id", name="uq_report_group_request"),
        sa.Column("report_name", sa.Text(), nullable=False),
        sa.Column("condition_reference", sa.Text(), nullable=False),
        sa.Column("phase", sa.Text(), nullable=False),
        sa.Column("frequency", sa.Text()),
        sa.Column("submitted_on", sa.Date(), nullable=False),
        sa.Column("submitted_by", sa.String(), sa.ForeignKey("users.auth_guid"), nullable=False),
    )
    op.create_index("ix_report_submission_groups_package_id", "report_submission_groups", ["package_id"])
    op.add_column("submissions", sa.Column("report_group_id", sa.Integer(), sa.ForeignKey("report_submission_groups.id")))
    op.create_index("ix_submissions_report_group_id", "submissions", ["report_group_id"])
    op.execute("""
        INSERT INTO packages (account_project_id, type_id, name, is_other_reports, status, active, enforceable, created_date)
        SELECT ap.id, (SELECT id FROM package_types WHERE name = 'Report' AND start_phase_id IS NULL AND end_phase_id IS NULL),
               'Other Reports & Recurring Submissions', true, ARRAY['NEW']::packagestatus[], true, false, now()
        FROM account_projects ap
    """)
    op.execute("""
        INSERT INTO items (package_id, type_id, sort_order, status, version, created_date)
        SELECT p.id, pit.item_type_id, pit.sort_order, 'NEW', 1, now()
        FROM packages p JOIN package_item_types pit ON pit.package_type_id = p.type_id WHERE p.is_other_reports
    """)
    op.execute("INSERT INTO package_metadata (package_id, created_date) SELECT id, now() FROM packages WHERE is_other_reports")


def downgrade():
    """Remove the empty containers before reverting the schema."""
    op.execute("""DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM report_submission_groups) OR EXISTS (
            SELECT 1 FROM packages p JOIN items i ON i.package_id=p.id
            JOIN submissions s ON s.item_id=i.id WHERE p.is_other_reports
        ) THEN RAISE EXCEPTION 'Other Reports contains submissions'; END IF;
    END $$""")
    op.execute("DELETE FROM packages WHERE is_other_reports")
    op.drop_column("submissions", "report_group_id")
    op.drop_table("report_submission_groups")
    op.drop_column("packages", "is_other_reports")
