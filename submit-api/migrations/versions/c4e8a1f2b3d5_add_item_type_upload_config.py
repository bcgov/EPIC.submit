"""Add upload_config to item_types

Stores the optional upload layout (sections, labels, folders) for DOCUMENT_UPLOAD item types so
it can be configured from the admin UI. A null value keeps the built-in layout.

Revision ID: c4e8a1f2b3d5
Revises: b8d2f4a6c1e3
Create Date: 2026-12-03 09:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = 'c4e8a1f2b3d5'
down_revision = 'b8d2f4a6c1e3'
branch_labels = None
depends_on = None


def upgrade():
    """Add the nullable upload_config column."""
    with op.batch_alter_table('item_types', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                'upload_config',
                postgresql.JSONB(astext_type=sa.Text()),
                nullable=True,
                comment='Upload layout for DOCUMENT_UPLOAD item types; null keeps the built-in layout',
            )
        )


def downgrade():
    """Drop the upload_config column."""
    with op.batch_alter_table('item_types', schema=None) as batch_op:
        batch_op.drop_column('upload_config')
