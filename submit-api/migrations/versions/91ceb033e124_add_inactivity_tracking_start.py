"""Give accounts without a recorded sign-in a full observation period."""
from alembic import op
import sqlalchemy as sa

revision = "91ceb033e124"
down_revision = "b8d2f4a6c1e3"
branch_labels = None
depends_on = None


def upgrade():
    """Start tracking existing accounts now and new accounts when created."""
    op.add_column("account_users", sa.Column(
        "inactivity_tracking_started_at", sa.DateTime(), nullable=False,
        server_default=sa.text("timezone('UTC', CURRENT_TIMESTAMP)"),
    ))


def downgrade():
    """Remove the fallback observation timestamp."""
    op.drop_column("account_users", "inactivity_tracking_started_at")
