"""Add NOT_ACCEPTED package status

Revision ID: b7c8d9e0f1a2
Revises: ab78d902c341
Create Date: 2026-12-15 10:00:00.000000

"""
from alembic import op


# revision identifiers, used by Alembic.
revision = 'b7c8d9e0f1a2'
down_revision = 'ab78d902c341'
branch_labels = None
depends_on = None


def upgrade():
    """Add the NOT_ACCEPTED value used by the Revised Application decision."""
    op.execute("ALTER TYPE packagestatus ADD VALUE IF NOT EXISTS 'NOT_ACCEPTED';")


def downgrade():
    """PostgreSQL cannot drop a value from an enum type, so nothing is reverted."""
