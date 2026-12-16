"""update SUBMISSION_ADMIN role description

Revision ID: d5f9b2c7e4a1
Revises: c4e8a1f2b3d5
Create Date: 2026-12-14 13:15:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'd5f9b2c7e4a1'
down_revision = 'c4e8a1f2b3d5'
branch_labels = None
depends_on = None


def upgrade():
    """Describe SUBMISSION_ADMIN as able to start submissions but not submit to EAO."""
    op.execute(
        sa.text(
            "UPDATE roles SET description = 'Can view, start and edit all submissions, current and future, "
            "in the selected project(s). Cannot submit to EAO or manage users.' "
            "WHERE role_name = 'SUBMISSION_ADMIN'"
        )
    )


def downgrade():
    """Revert the SUBMISSION_ADMIN role description."""
    op.execute(
        sa.text(
            "UPDATE roles SET description = 'Can manage all submissions within a project' "
            "WHERE role_name = 'SUBMISSION_ADMIN'"
        )
    )
