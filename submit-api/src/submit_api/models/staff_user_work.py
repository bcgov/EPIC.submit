"""Staff User Work model class.

Manages the junction between staff users and works with role assignments
"""
from __future__ import annotations

from sqlalchemy import CheckConstraint, Column, ForeignKey, UniqueConstraint

from .base_model import BaseModel
from .db import db


class StaffUserWork(BaseModel):
    """Definition of the Staff User Work entity.

    Junction table linking staff users to specific works with role assignments.
    """

    __tablename__ = 'staff_user_works'
    __table_args__ = (
        UniqueConstraint('staff_user_id', 'work_id', name='uq_staff_user_work'),
        CheckConstraint("role IN ('TEAM_LEAD', 'TEAM_MEMBER')", name='ck_staff_user_works_role'),
        db.Index('idx_staff_user_works_staff_user_id', 'staff_user_id'),
        db.Index('idx_staff_user_works_work_id', 'work_id'),
    )

    id = Column(
        db.Integer, primary_key=True, autoincrement=True,
        comment='Unique identifier for staff user work assignment'
    )
    staff_user_id = Column(
        db.Integer, ForeignKey('staff_users.id', ondelete='CASCADE'),
        nullable=False, comment='Staff user ID'
    )
    work_id = Column(
        db.Integer, ForeignKey('track_works.id', ondelete='CASCADE'),
        nullable=False, comment='Work ID from EPIC.track'
    )
    is_active = Column(
        db.Boolean, nullable=False, default=True,
        comment='Whether this assignment is currently active'
    )
    role = Column(
        db.String(20), nullable=True,
        comment='Role on this work from EPIC.track: TEAM_LEAD or TEAM_MEMBER. Null until the next sync'
    )

    staff_user = db.relationship(
        'StaffUser',
        foreign_keys=[staff_user_id],
        lazy='joined',
        back_populates='work_assignments')

    work = db.relationship('TrackWork', foreign_keys=[work_id], lazy='joined', back_populates='staff_assignments')

    @classmethod
    def find_by_staff_user_id(cls, staff_user_id: int):
        """Return active work assignments by staff user id."""
        return cls.query.filter_by(staff_user_id=staff_user_id, is_active=True).all()

    @classmethod
    def find_by_work_id(cls, work_id: int):
        """Return active staff user assignments by work id."""
        return cls.query.filter_by(work_id=work_id, is_active=True).all()

    @classmethod
    def get_or_create(cls, staff_user_id: int, work_id: int, session=None, role: str | None = None):
        """Create or get staff user work assignment.

        Args:
            staff_user_id: ID of the staff user
            work_id: ID of the work
            session: Optional database session
            role: Role on the work (TEAM_LEAD or TEAM_MEMBER). When given, it is stored on a new
                assignment and replaces the role of an existing one.

        Returns:
            StaffUserWork: The created or existing instance
        """
        existing = cls.query.filter_by(
            staff_user_id=staff_user_id,
            work_id=work_id
        ).first()

        if existing:
            # Reactivate if inactive, and keep the role in step with EPIC.track
            changed = False
            if not existing.is_active:
                existing.is_active = True
                changed = True
            if role is not None and existing.role != role:
                existing.role = role
                changed = True
            if changed:
                existing.persist(session)
            return existing

        new_instance = cls(
            staff_user_id=staff_user_id,
            work_id=work_id,
            is_active=True,
            role=role
        )

        return new_instance.persist(session)

    @classmethod
    def find_by_staff_user_and_work(cls, staff_user_id: int, work_id: int):
        """Find assignment by staff user and work."""
        return cls.query.filter_by(
            staff_user_id=staff_user_id,
            work_id=work_id
        ).first()
