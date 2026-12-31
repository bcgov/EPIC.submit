"""Account Project Work model class.

Manages the junction between account projects and works
"""
from __future__ import annotations

from sqlalchemy import Column, ForeignKey, UniqueConstraint

from .base_model import BaseModel
from .db import db


class AccountProjectWork(BaseModel):
    """Definition of the Account Project Work entity.

    Junction table linking account projects to specific works.
    """

    __tablename__ = 'account_project_works'
    __table_args__ = (
        UniqueConstraint('account_project_id', 'work_id', name='uq_account_project_work'),
        db.Index('idx_account_project_works_account_project_id', 'account_project_id'),
        db.Index('idx_account_project_works_work_id', 'work_id'),
    )

    id = Column(
        db.Integer, primary_key=True, autoincrement=True,
        comment='Unique identifier for account project work association'
    )
    account_project_id = Column(
        db.Integer, ForeignKey('account_projects.id', ondelete='CASCADE'),
        nullable=False, comment='Account project ID'
    )
    work_id = Column(
        db.Integer, ForeignKey('track_works.id'),
        nullable=False, comment='Work ID from EPIC.track'
    )
    is_active = Column(
        db.Boolean, nullable=False, default=True,
        comment='Whether this association is currently active'
    )

    account_project = db.relationship(
        'AccountProject',
        foreign_keys=[account_project_id],
        lazy='joined',
        back_populates='account_project_works')

    work = db.relationship('TrackWork', foreign_keys=[work_id], lazy='joined')

    packages = db.relationship(
        'Package',
        primaryjoin='Package.account_project_work_id==AccountProjectWork.id',
        lazy='select',
        cascade='all, delete',
        passive_deletes=True,
        back_populates='account_project_work')

    @property
    def has_archived_packages(self) -> bool:
        """Return True once any package of this account project work has been archived."""
        # pylint: disable=import-outside-toplevel
        from .package import Package
        return db.session.query(
            db.session.query(Package.id).filter(
                Package.account_project_work_id == self.id, Package.archived_on.isnot(None)
            ).exists()
        ).scalar()

    @property
    def archived_phase_sort_orders(self) -> list[int]:
        """Return the sorted, distinct last-phase sort orders of the package types archived for this work.

        Each archived package type contributes the highest sort order of the phases it is mapped to, so the
        UI can tell whether archived documents belong to an earlier phase than a given card. Package types
        without phases are left out.
        """
        # pylint: disable=import-outside-toplevel
        from .package import Package
        from .package_type import PackageType
        package_types = PackageType.query.join(Package, Package.type_id == PackageType.id).filter(
            Package.account_project_work_id == self.id, Package.archived_on.isnot(None)
        ).distinct().all()
        orders = {
            max(mapping.phase.sort_order or 0 for mapping in package_type.phase_mappings)
            for package_type in package_types if package_type.phase_mappings
        }
        return sorted(orders)

    @classmethod
    def find_by_account_project_id(cls, account_project_id: int):
        """Return account project works by account project id."""
        return cls.query.filter_by(account_project_id=account_project_id, is_active=True).all()

    @classmethod
    def find_by_work_id(cls, work_id: int):
        """Return account project works by work id."""
        return cls.query.filter_by(work_id=work_id, is_active=True).all()

    @classmethod
    def get_or_create(cls, account_project_id: int, work_id: int, session=None):
        """Create or get account project work.

        Args:
            account_project_id: ID of the account project
            work_id: ID of the work
            session: Optional database session

        Returns:
            AccountProjectWork: The created or existing instance
        """
        existing = cls.query.filter_by(
            account_project_id=account_project_id,
            work_id=work_id
        ).first()

        if existing:
            if not existing.is_active:
                existing.is_active = True
                existing.persist(session)
            return existing

        new_instance = cls(
            account_project_id=account_project_id,
            work_id=work_id,
            is_active=True
        )

        return new_instance.persist(session)
