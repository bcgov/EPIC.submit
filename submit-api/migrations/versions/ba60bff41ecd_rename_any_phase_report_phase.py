"""Rename the legacy any-phase report phase to "Any Phase as Required"."""
from alembic import op


revision = "ba60bff41ecd"
down_revision = "e27cd1ba33cd"
branch_labels = None
depends_on = None


def upgrade():
    """Move stored obligations onto the condition repo's renamed phase."""
    op.execute(
        "UPDATE project_reports SET phase = 'Any Phase as Required' "
        "WHERE phase = 'Phase-Agnostic (submittable at any point)'"
    )


def downgrade():
    """No-op: migrated rows cannot be told apart from rows synced under the new name."""
