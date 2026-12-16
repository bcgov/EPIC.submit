"""Track Work model class.

Manages work data synchronized from EPIC.track
"""
from __future__ import annotations

from sqlalchemy import Column, ForeignKey

from .base_model import BaseModel
from .db import db
from .package_type import PackageType


class TrackWork(BaseModel):
    """Definition of the Track Work entity.

    This is a read-only table synchronized from EPIC.track via cron job.
    """

    __tablename__ = 'track_works'

    id = Column(db.Integer, primary_key=True, autoincrement=False, comment='Work ID from EPIC.track')
    project_id = Column(db.Integer, ForeignKey('projects.id'), nullable=False, comment='Associated project ID')
    current_phase_id = Column(
        db.Integer, ForeignKey('track_phases.id'), nullable=True,
        comment='Current phase of the work'
    )
    work_state = Column(db.String(50), nullable=True, comment='Current state (e.g., IN_PROGRESS, COMPLETED)')
    title = Column(db.String(500), nullable=True, comment='Work title')
    contact_email = Column(
        db.String(200), nullable=True,
        comment='Contact email for the work from EPIC.track'
    )
    is_active = Column(db.Boolean, nullable=False, default=True, comment='Whether this work is currently active')
    is_deleted = Column(db.Boolean, nullable=False, default=False, comment='Soft delete flag')

    project = db.relationship('Project', foreign_keys=[project_id], lazy='joined')
    current_phase = db.relationship('TrackPhase', foreign_keys=[current_phase_id], lazy='joined')
    staff_assignments = db.relationship(
        'StaffUserWork',
        foreign_keys='StaffUserWork.work_id',
        lazy='select',
        cascade='all, delete',
        passive_deletes=True,
        back_populates='work'
    )

    __table_args__ = (
        db.Index('idx_track_works_project_id', 'project_id'),
        db.Index('idx_track_works_work_state', 'work_state'),
    )

    @property
    def phase_label(self) -> str | None:
        """Return the submission label configured for the work's current phase, if any.

        This is the phase_label of the first package type (by id) mapped to the work's current phase
        (as its start, middle or end phase) and which has a label.
        """
        if not self.current_phase_id:
            return None
        return next(
            (pt.phase_label for pt in PackageType.find_by_phase_id(self.current_phase_id) if pt.phase_label),
            None
        )

    @property
    def awaiting_phase_name(self) -> str | None:
        """Return the name of the end phase the work has yet to reach.

        For a package type mapped to the work's current phase whose end phase is a different phase, the
        proponent is told the project is not in that end phase yet. This applies in the start phase and in
        any middle phase, but not in the end phase. Returns None when no package type for the current phase
        has a different end phase.
        """
        if not self.current_phase_id:
            return None
        for package_type in PackageType.find_by_phase_id(self.current_phase_id):
            end_phase = package_type.end_phase
            if end_phase is not None and end_phase.id != self.current_phase_id:
                return end_phase.display_name or end_phase.name
        return None

    @property
    def accepts_submissions(self) -> bool:
        """Return True when at least one package type is configured for the work's current phase.

        A phase without a package type, or one that has ``enable_submit`` turned off, has nothing to submit.
        """
        if not self.current_phase_id:
            return False
        return bool(PackageType.find_by_phase_id(self.current_phase_id))

    def to_dict(self):
        """Convert object to dictionary."""
        return {
            "id": self.id,
            "project_id": self.project_id,
            "current_phase_id": self.current_phase_id,
            "current_phase": self.current_phase.to_dict() if self.current_phase else None,
            "phase_label": self.phase_label,
            "awaiting_phase_name": self.awaiting_phase_name,
            "accepts_submissions": self.accepts_submissions,
            "work_state": self.work_state,
            "title": self.title,
            "contact_email": self.contact_email,
        }

    def is_in_specific_phase(self, phase_name: str, work_type_name: str):
        """Determines if work is in specific phase."""
        return (
            self.current_phase.name == phase_name and
            self.current_phase.work_type_name == work_type_name
        )

    @classmethod
    def find_by_project_id(cls, project_id: int):
        """Return works by project id."""
        return cls.query.filter_by(project_id=project_id, is_deleted=False).all()

    @classmethod
    def find_active_works(cls):
        """Return all active works."""
        return cls.query.filter_by(is_active=True, is_deleted=False).all()
