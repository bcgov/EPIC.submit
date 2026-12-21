"""Store report condition numbers as text so identifiers like A7 can be synced

Existing whole numbers keep their value (7 becomes '7').

Revision ID: c8d9e0f1a2b3
Revises: b7c8d9e0f1a2
Create Date: 2026-12-21 10:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c8d9e0f1a2b3'
down_revision = 'b7c8d9e0f1a2'
branch_labels = None
depends_on = None


def upgrade():
    """Convert the column to text."""
    op.alter_column(
        'project_reports', 'condition_number',
        existing_type=sa.Integer(), type_=sa.String(length=50), existing_nullable=True,
        postgresql_using='condition_number::text',
    )


def downgrade():
    """Convert back to whole numbers. PostgreSQL refuses this while a value such as A7 exists."""
    op.alter_column(
        'project_reports', 'condition_number',
        existing_type=sa.String(length=50), type_=sa.Integer(), existing_nullable=True,
        postgresql_using='condition_number::integer',
    )
