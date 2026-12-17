"""Use Provide for the MP and IEM submission purpose across all package versions."""
from alembic import op


revision = 'ab78d902c341'
down_revision = 'e1d2c3b4a5f6'
branch_labels = None
depends_on = None


def upgrade():
    """Only change the legacy purpose, leaving milestone and time attributes alone."""
    op.execute("""
        UPDATE package_metadata AS m
        SET json = jsonb_set(m.json::jsonb, '{main_condition,condition_attributes,submitted_to_eao_for}',
                             '"Provide"'::jsonb, false)::json
        FROM packages AS p JOIN package_types AS t ON t.id = p.type_id
        WHERE m.package_id = p.id
          AND t.name IN ('Management Plan', 'IEM')
          AND m.json #>> '{main_condition,condition_attributes,submitted_to_eao_for}' = 'N/A'
    """)


def downgrade():
    """Keep Provide because new and converted values cannot be distinguished."""
