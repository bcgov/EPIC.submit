"""Add is_deleted to packages

Revision ID: e1d2c3b4a5f6
Revises: f3a9c1d2e7b4
Create Date: 2026-12-14 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'e1d2c3b4a5f6'
down_revision = 'f3a9c1d2e7b4'
branch_labels = None
depends_on = None


def upgrade():
    """Add the is_deleted soft delete flag; existing packages are not deleted."""
    with op.batch_alter_table('packages', schema=None) as batch_op:
        batch_op.add_column(sa.Column(
            'is_deleted', sa.Boolean(), nullable=False, server_default=sa.false(),
            comment='Soft delete flag: the package was deleted by the Regulated Party before submission'))


def downgrade():
    """Drop the is_deleted column."""
    with op.batch_alter_table('packages', schema=None) as batch_op:
        batch_op.drop_column('is_deleted')
