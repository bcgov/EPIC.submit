"""Add role to staff_user_works

Revision ID: 7b3e9a1c5d20
Revises: c8d9e0f1a2b3
Create Date: 2026-08-01 10:00:00.000000

Stores the role a staff user holds on each work (TEAM_LEAD or TEAM_MEMBER). The Keycloak groups
are per user, so a user who leads one work and is a member of another holds both roles there.
Existing rows stay null until the next EPIC.track sync fills them in; a null role leaves the
Keycloak role check unchanged.
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '7b3e9a1c5d20'
down_revision = 'c8d9e0f1a2b3'
branch_labels = None
depends_on = None


def upgrade():
    """Add the nullable role column and its check constraint."""
    with op.batch_alter_table('staff_user_works', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                'role',
                sa.String(length=20),
                nullable=True,
                comment='Role on this work from EPIC.track: TEAM_LEAD or TEAM_MEMBER. Null until the next sync'
            )
        )
        batch_op.create_check_constraint(
            'ck_staff_user_works_role',
            "role IN ('TEAM_LEAD', 'TEAM_MEMBER')"
        )


def downgrade():
    """Drop the role column and its check constraint."""
    with op.batch_alter_table('staff_user_works', schema=None) as batch_op:
        batch_op.drop_constraint('ck_staff_user_works_role', type_='check')
        batch_op.drop_column('role')
