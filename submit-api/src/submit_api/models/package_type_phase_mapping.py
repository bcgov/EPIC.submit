"""Package type phase mapping model class.

Maps a package type to every track phase in which it can be submitted.
"""
from __future__ import annotations

from sqlalchemy import Column, ForeignKey, UniqueConstraint, text
from sqlalchemy.orm import relationship

from .base_model import BaseModel
from .db import db


class PackageTypePhaseMapping(BaseModel):
    """A track phase in which a package type can be submitted.

    A package type has one start phase and one end phase, flagged here, and any number of middle phases
    between them. A package type whose start and end phase are the same has a single row with both flags set.
    """

    __tablename__ = 'package_type_phase_mapping'
    __table_args__ = (
        UniqueConstraint('package_type_id', 'phase_id', name='uq_package_type_phase_mapping'),
        db.Index(
            'uq_package_type_phase_mapping_start', 'package_type_id', unique=True,
            postgresql_where=text('is_start')
        ),
        db.Index(
            'uq_package_type_phase_mapping_end', 'package_type_id', unique=True,
            postgresql_where=text('is_end')
        ),
        db.Index('idx_package_type_phase_mapping_phase_id', 'phase_id'),
    )

    id = Column(db.Integer, primary_key=True, autoincrement=True)
    package_type_id = Column(
        db.Integer, ForeignKey('package_types.id'), nullable=False,
        comment='Package type that can be submitted in the phase'
    )
    phase_id = Column(
        db.Integer, ForeignKey('track_phases.id'), nullable=False,
        comment='Track phase in which the package type can be submitted'
    )
    is_start = Column(
        db.Boolean, nullable=False, default=False,
        comment='Whether this is the first phase of the package type'
    )
    is_end = Column(
        db.Boolean, nullable=False, default=False,
        comment='Whether this is the last phase of the package type'
    )

    package_type = relationship('PackageType', back_populates='phase_mappings')
    phase = relationship('TrackPhase', foreign_keys=[phase_id], lazy='joined')
