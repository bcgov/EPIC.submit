"""Merge the staff work role and collaborator access migrations."""

revision = '3dd80a81cdee'
down_revision = ('7b3e9a1c5d20', 'c4e8a2d6f1b9')
branch_labels = None
depends_on = None


def upgrade():
    """Join both migration paths without changing schema or data."""


def downgrade():
    """Restore both parent heads without reverting either migration."""
