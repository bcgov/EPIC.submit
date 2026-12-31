"""merge heads ba60bff41ecd and d5f9b2c7e4a1

Revision ID: e1a2b3c4d5f6
Revises: ba60bff41ecd, d5f9b2c7e4a1
Create Date: 2026-12-15 09:00:00.000000

"""

# revision identifiers, used by Alembic.
revision = 'e1a2b3c4d5f6'
down_revision = ('ba60bff41ecd', 'd5f9b2c7e4a1')
branch_labels = None
depends_on = None


def upgrade():
    """Merge only: both parent migrations are independent data updates."""


def downgrade():
    """Merge only: nothing to revert."""
