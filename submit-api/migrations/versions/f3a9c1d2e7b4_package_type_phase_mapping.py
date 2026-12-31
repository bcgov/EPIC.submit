"""Package type phase mapping

Maps a package type to every phase in which it can be submitted (start, middle and end phases) in the new
package_type_phase_mapping table. Existing start_phase_id / end_phase_id values are backfilled as the start and
end rows, then the columns, their foreign keys, indexes and the unique constraint are dropped.

Revision ID: f3a9c1d2e7b4
Revises: e1a2b3c4d5f6
Create Date: 2026-12-01 00:00:01.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'f3a9c1d2e7b4'
down_revision = 'e1a2b3c4d5f6'
branch_labels = None
depends_on = None


def upgrade():
    """Create the mapping table, backfill it from the start/end columns and drop the columns."""
    op.create_table(
        'package_type_phase_mapping',
        sa.Column('created_date', sa.DateTime(), nullable=False),
        sa.Column('updated_date', sa.DateTime(), nullable=True),
        sa.Column('created_by', sa.String(length=50), nullable=True),
        sa.Column('updated_by', sa.String(length=50), nullable=True),
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('package_type_id', sa.Integer(), nullable=False,
                  comment='Package type that can be submitted in the phase'),
        sa.Column('phase_id', sa.Integer(), nullable=False,
                  comment='Track phase in which the package type can be submitted'),
        sa.Column('is_start', sa.Boolean(), nullable=False,
                  comment='Whether this is the first phase of the package type'),
        sa.Column('is_end', sa.Boolean(), nullable=False,
                  comment='Whether this is the last phase of the package type'),
        sa.ForeignKeyConstraint(['package_type_id'], ['package_types.id']),
        sa.ForeignKeyConstraint(['phase_id'], ['track_phases.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('package_type_id', 'phase_id', name='uq_package_type_phase_mapping'),
    )
    op.create_index('idx_package_type_phase_mapping_phase_id', 'package_type_phase_mapping', ['phase_id'])
    op.create_index(
        'uq_package_type_phase_mapping_start', 'package_type_phase_mapping', ['package_type_id'],
        unique=True, postgresql_where=sa.text('is_start'))
    op.create_index(
        'uq_package_type_phase_mapping_end', 'package_type_phase_mapping', ['package_type_id'],
        unique=True, postgresql_where=sa.text('is_end'))

    # One row per distinct phase. A package type whose start and end phase are the same gets a single row
    # carrying both flags.
    op.execute("""
        INSERT INTO package_type_phase_mapping (created_date, created_by, package_type_id, phase_id, is_start, is_end)
        SELECT now(), 'migration', id, phase_id, bool_or(is_start), bool_or(is_end)
        FROM (
            SELECT id, start_phase_id AS phase_id, TRUE AS is_start, (start_phase_id = end_phase_id) AS is_end
            FROM package_types WHERE start_phase_id IS NOT NULL
            UNION ALL
            SELECT id, end_phase_id AS phase_id, (start_phase_id = end_phase_id) AS is_start, TRUE AS is_end
            FROM package_types WHERE end_phase_id IS NOT NULL
        ) AS phases
        GROUP BY id, phase_id
    """)

    with op.batch_alter_table('package_types', schema=None) as batch_op:
        batch_op.drop_constraint('uq_package_type_name_phase_range', type_='unique')
    op.drop_index('idx_package_types_end_phase_id', table_name='package_types')
    op.drop_index('idx_package_types_start_phase_id', table_name='package_types')
    op.drop_constraint('fk_package_types_end_phase_id', 'package_types', type_='foreignkey')
    op.drop_constraint('fk_package_types_start_phase_id', 'package_types', type_='foreignkey')
    op.drop_column('package_types', 'end_phase_id')
    op.drop_column('package_types', 'start_phase_id')


def downgrade():
    """Restore start_phase_id / end_phase_id from the mapping rows. Middle phases are lost."""
    op.add_column('package_types', sa.Column(
        'start_phase_id', sa.Integer(), nullable=True,
        comment='First track phase in which this package type can be submitted'))
    op.add_column('package_types', sa.Column(
        'end_phase_id', sa.Integer(), nullable=True,
        comment='Last track phase in which this package type can be submitted'))
    op.execute("""
        UPDATE package_types SET start_phase_id = mapping.phase_id
        FROM package_type_phase_mapping AS mapping
        WHERE mapping.package_type_id = package_types.id AND mapping.is_start
    """)
    op.execute("""
        UPDATE package_types SET end_phase_id = mapping.phase_id
        FROM package_type_phase_mapping AS mapping
        WHERE mapping.package_type_id = package_types.id AND mapping.is_end
    """)
    op.create_foreign_key(
        'fk_package_types_start_phase_id', 'package_types', 'track_phases', ['start_phase_id'], ['id'])
    op.create_foreign_key(
        'fk_package_types_end_phase_id', 'package_types', 'track_phases', ['end_phase_id'], ['id'])
    op.create_index('idx_package_types_start_phase_id', 'package_types', ['start_phase_id'])
    op.create_index('idx_package_types_end_phase_id', 'package_types', ['end_phase_id'])
    with op.batch_alter_table('package_types', schema=None) as batch_op:
        batch_op.create_unique_constraint(
            'uq_package_type_name_phase_range', ['name', 'start_phase_id', 'end_phase_id'])

    op.drop_index('uq_package_type_phase_mapping_end', table_name='package_type_phase_mapping')
    op.drop_index('uq_package_type_phase_mapping_start', table_name='package_type_phase_mapping')
    op.drop_index('idx_package_type_phase_mapping_phase_id', table_name='package_type_phase_mapping')
    op.drop_table('package_type_phase_mapping')
