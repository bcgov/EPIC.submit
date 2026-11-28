"""Identify the first package created for a management plan requirement.

Revision ID: a49e281cd107
Revises: b8d2f4a6c1e3
"""
from alembic import op
import sqlalchemy as sa


revision = 'a49e281cd107'
down_revision = 'b8d2f4a6c1e3'
branch_labels = None
depends_on = None


def upgrade():
    """Historical packages continue to match using their main condition snapshot."""
    op.add_column('packages', sa.Column('plan_condition_number', sa.Integer(), nullable=True))
    op.add_column('packages', sa.Column('normalized_plan_name', sa.Text(), nullable=True))
    op.create_index('uq_packages_plan_requirement', 'packages',
                    ['account_project_id', 'type_id', 'plan_condition_number', 'normalized_plan_name'],
                    unique=True, postgresql_where=sa.text('normalized_plan_name IS NOT NULL'))


def downgrade():
    """Remove the creation guard."""
    op.drop_index('uq_packages_plan_requirement', table_name='packages')
    op.drop_column('packages', 'normalized_plan_name')
    op.drop_column('packages', 'plan_condition_number')
