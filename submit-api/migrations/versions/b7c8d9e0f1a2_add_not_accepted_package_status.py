"""Add NOT_ACCEPTED package status

Revision ID: b7c8d9e0f1a2
Revises: e1d2c3b4a5f6
Create Date: 2026-12-15 10:00:00.000000

"""
from alembic import op


# revision identifiers, used by Alembic.
revision = 'b7c8d9e0f1a2'
down_revision = 'e1d2c3b4a5f6'
branch_labels = None
depends_on = None


def upgrade():
    """Add the NOT_ACCEPTED value used by the Revised Application decision."""
    op.execute("ALTER TYPE packagestatus ADD VALUE IF NOT EXISTS 'NOT_ACCEPTED';")


def downgrade():
    """PostgreSQL cannot drop a value from an enum type, so nothing is reverted."""
