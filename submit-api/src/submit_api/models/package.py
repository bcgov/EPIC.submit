"""Submission package model class.

Manages the package
"""
from __future__ import annotations

import enum

from sqlalchemy import Column, Enum, ForeignKey
from sqlalchemy import false as sa_false
from sqlalchemy.orm import joinedload

from submit_api.enums.management_plan import ManagementPlanSubmissionPurpose
from submit_api.enums.package_type import (
    AWAITING_APPROVAL_STATUS_NAME, FINISHED_PACKAGE_STATUS_NAMES, PackageTypeEnum)
from submit_api.exceptions import BadRequestError, ResourceExistsError
from .package_version import PackageVersion
from .base_model import BaseModel
from .db import db


class NonCanonicalPackageStatus(enum.Enum):
    """Enum for non-canonical package statuses."""

    NOT_STARTED = "NOT_STARTED"
    UPDATED = "UPDATED"
    UPDATE_REQUESTED = "UPDATE_REQUESTED"
    REVISION_REQUESTED = "REVISION_REQUESTED"
    REVISION_REQUIRED = "REVISION_REQUIRED"

    @classmethod
    def check_value(cls, value):
        """Check if a value is a valid non-canonical package status."""
        for member in cls:
            if member.value == value:
                return member
        return None


class PackageStatus(enum.Enum):
    """Enum for package statuses."""

    IN_REVIEW = 'IN_REVIEW'
    APPROVED = 'APPROVED'
    ACCEPTED = 'ACCEPTED'
    SATISFIED = 'SATISFIED'
    REJECTED = 'REJECTED'
    REVIEWED = 'REVIEWED'
    PROVIDED = 'PROVIDED'
    SUBMITTED = 'SUBMITTED'
    PARTIALLY_COMPLETED = 'PARTIALLY_COMPLETED'
    COMPLETED = 'COMPLETED'
    NEW_SUBMISSION = 'NEW_SUBMISSION'
    NEW = 'NEW'
    IN_PROGRESS = 'IN_PROGRESS'
    PASSED_CONSULTATION_CHECK = 'PASSED_CONSULTATION_CHECK'
    FAILED_CONSULTATION_CHECK = 'FAILED_CONSULTATION_CHECK'
    UNDER_REVIEW = 'UNDER_REVIEW'
    UNDER_CONSULTATION_CHECK = 'UNDER_CONSULTATION_CHECK'
    REVIEW_REJECTED = 'REVIEW_REJECTED'
    REVIEW_NOT_COMPLETED = 'REVIEW_NOT_COMPLETED'
    CREATED = 'CREATED'
    AWAITING_MANAGER_APPROVAL = 'AWAITING_MANAGER_APPROVAL'
    CC_AWAITING_MANAGER_APPROVAL = 'CC_AWAITING_MANAGER_APPROVAL'
    MP_AWAITING_MANAGER_APPROVAL = 'MP_AWAITING_MANAGER_APPROVAL'
    IEM_AWAITING_MANAGER_APPROVAL = 'IEM_AWAITING_MANAGER_APPROVAL'
    REVISION_REQUIRED = 'REVISION_REQUIRED'
    NO_REVISION_REQUIRED = 'NO_REVISION_REQUIRED'
    RESUBMITTED = 'RESUBMITTED'
    REQUESTED_BY_EAO = 'REQUESTED_BY_EAO'
    INTERNAL_VERIFICATION = "INTERNAL_VERIFICATION"
    VERIFIED = "VERIFIED"
    # Deprecated: no longer derived (replaced by READY_FOR_ACKNOWLEDGEMENT). Kept only because
    # PostgreSQL cannot drop a value from the packagestatus enum.
    PENDING_ACKNOWLEDGEMENT = "PENDING_ACKNOWLEDGEMENT"
    # All documents of a type B/C package are verified; the package can be acknowledged.
    READY_FOR_ACKNOWLEDGEMENT = "READY_FOR_ACKNOWLEDGEMENT"
    ACKNOWLEDGED = 'ACKNOWLEDGED'
    UPDATE_REQUESTED = "UPDATE_REQUESTED"
    UPDATED = "UPDATED"
    READY_FOR_APPROVAL = "READY_FOR_APPROVAL"
    NOT_APPROVED = 'NOT_APPROVED'
    NOT_ACCEPTED = 'NOT_ACCEPTED'
    WITHDRAWN = 'WITHDRAWN'
    # The newest main report/notification document was uploaded by EAO staff on
    # behalf of the Regulated Party. Report-card status only; never an item or
    # submission status. The EAO-uploaded signal is provided by SUBMIT-1041.
    UPLOADED_BY_EAO = 'UPLOADED_BY_EAO'

    @classmethod
    def check_value(cls, value):
        """Check if a value is a valid package status."""
        for member in cls:
            if member.value == value:
                return member
        return None


class Package(BaseModel):
    """Definition of the package entity."""

    __tablename__ = 'packages'

    id = Column(db.Integer, primary_key=True, autoincrement=True)
    account_project_id = Column(db.Integer, ForeignKey(
        'account_projects.id', ondelete='CASCADE'), nullable=False)
    name = Column(db.String(255), nullable=False)
    description = Column(db.String(500), nullable=True, comment="Description of the package")
    type_id = Column(db.Integer, ForeignKey(
        'package_types.id'), nullable=False)
    type = db.relationship('PackageType', foreign_keys=[
                           type_id], lazy='joined')
    account_project_work_id = Column(db.Integer, ForeignKey(
        'account_project_works.id', ondelete='SET NULL'), nullable=True)
    account_project_work = db.relationship('AccountProjectWork', foreign_keys=[
                           account_project_work_id], lazy='joined', back_populates='packages')
    is_other_reports = Column(db.Boolean, nullable=False, server_default=db.false())
    report_groups = db.relationship(
        "ReportSubmissionGroup",
        order_by="(ReportSubmissionGroup.submitted_on.desc(), ReportSubmissionGroup.id.desc())",
        passive_deletes=True, cascade="all, delete",
    )
    project_report_id = Column(db.Integer, ForeignKey(
        'project_reports.id', ondelete='SET NULL'), nullable=True)
    project_report = db.relationship('ProjectReport', foreign_keys=[
                           project_report_id], lazy='joined')
    submitted_on = Column(db.DateTime, nullable=True)
    submitted_by = Column(db.String, ForeignKey(
        'users.auth_guid', name='packages_submitted_by_fkey'), nullable=True)
    submitted_by_user = db.relationship(
        'User', foreign_keys=[submitted_by], lazy='joined')
    completed_on = Column(db.DateTime, nullable=True)
    archived_on = Column(
        db.DateTime, nullable=True,
        comment="When the package was archived because its work moved past the package type's phase range")
    is_deleted = Column(
        db.Boolean, nullable=False, default=False, server_default=sa_false(),
        comment="Soft delete flag: the package was deleted by the Regulated Party before submission")
    decision_date = Column(db.DateTime, nullable=True)
    meta = db.relationship(
        'PackageMetadata', backref='package', lazy='joined', uselist=False, cascade='all, delete', passive_deletes=True)
    items = db.relationship('Item', backref='package',
                            lazy='select', order_by='Item.sort_order', cascade='all, delete', passive_deletes=True)
    status = Column(db.ARRAY(Enum(PackageStatus)), nullable=False,
                    default=[PackageStatus.NEW.value])
    active = Column(db.Boolean, nullable=False, default=True)
    enforceable = Column(db.Boolean, nullable=False, default=False)
    version_id = Column(db.Integer, ForeignKey(
        'package_versions.id'), nullable=True)
    version = db.relationship('PackageVersion', foreign_keys=[
                              version_id], lazy='joined')

    __table_args__ = (
        db.Index("uq_other_reports_project", "account_project_id", unique=True,
                 postgresql_where=db.text("is_other_reports")),
        db.Index('idx_packages_account_project_id', 'account_project_id'),
        db.Index('idx_packages_account_project_work_id', 'account_project_work_id',
                 postgresql_where=db.text('account_project_work_id IS NOT NULL')),
        db.Index('idx_packages_project_report_id', 'project_report_id',
                 postgresql_where=db.text('project_report_id IS NOT NULL')),
        db.Index('idx_packages_archived_on', 'archived_on'),
    )

    _update_requests = db.relationship(
        'UpdateRequest',
        backref='package',
        lazy='joined')

    internal_staff_documents = db.relationship('InternalStaffDocument',
                                               backref='package',
                                               lazy='joined',
                                               cascade='all, delete',
                                               passive_deletes=True)

    @property
    def is_archived(self) -> bool:
        """Return True once the package has been archived."""
        return self.archived_on is not None

    def ensure_not_archived(self):
        """Raise a 409 when the package is archived, since archived packages accept no changes."""
        if self.is_archived:
            raise ResourceExistsError("This package is archived and can no longer be changed.")

    @property
    def is_withdrawn(self) -> bool:
        """Return True once the proponent has withdrawn the package."""
        return PackageStatus.WITHDRAWN in (self.status or [])

    def ensure_not_withdrawn(self):
        """Raise a 400 when the package is withdrawn, since a withdrawn package is closed to every action."""
        if self.is_withdrawn:
            raise BadRequestError("This package has been withdrawn and can no longer be changed.")

    @property
    def is_finished(self) -> bool:
        """Return True when the status holds an end status and the package is not awaiting approval."""
        names = {getattr(s, 'value', s) for s in (self.status or [])}
        return bool(names & FINISHED_PACKAGE_STATUS_NAMES) and AWAITING_APPROVAL_STATUS_NAME not in names

    @property
    def is_provided_plan(self):
        """Whether this management plan or IEM ToE is provided without a review decision."""
        if self.type.name not in (PackageTypeEnum.MANAGEMENT_PLAN.value, PackageTypeEnum.IEM.value) or not self.meta:
            return False
        condition = (self.meta.json or {}).get('main_condition') or {}
        attributes = condition.get('condition_attributes') or {}
        return attributes.get('submitted_to_eao_for') == ManagementPlanSubmissionPurpose.PROVIDE.value

    @property
    def update_requests(self):
        """Get the active update requests for the package."""
        return [ur for ur in self._update_requests if ur.active]

    @property
    def all_update_requests(self):
        """Get all update requests for the package."""
        return self._update_requests

    @property
    def is_latest_version(self):
        """Return True when this package is the latest version in its version lineage.

        A package with no version record is treated as the latest (single-version lineage).
        Deleted versions do not count.
        """
        if not self.version:
            return True
        latest = PackageVersion.get_live_by_original_package_id(self.version.original_package_id)
        if not latest:
            return True
        return self.version.version == latest[0].version

    @classmethod
    def get_package_by_id_with_items(cls, package_id: int):
        """Return model by package id, or None when the package is missing or deleted."""
        return cls.query.filter_by(id=package_id, is_deleted=False).options(joinedload(Package.items)).first()

    @classmethod
    def get_all_package_by_ids(cls, package_ids: list[int]):
        """Return model by package ids."""
        return cls.query.filter(Package.id.in_(package_ids)).all()

    @classmethod
    def get_all_latest_packages_by_original_package_ids(cls, original_package_ids: list[int]):
        """Return the package with the greatest version of each original package id, ignoring deleted packages."""
        subquery = (db.session.query(
            PackageVersion.original_package_id,
            db.func.max(PackageVersion.version).label('max_version')
        ).join(cls, cls.version_id == PackageVersion.id)
                    .filter(PackageVersion.original_package_id.in_(original_package_ids), cls.is_deleted.is_(False))
                    .group_by(PackageVersion.original_package_id).subquery())

        return cls.query.join(PackageVersion).join(
            subquery,
            (PackageVersion.original_package_id == subquery.c.original_package_id) &
            (PackageVersion.version == subquery.c.max_version)
        ).filter(cls.is_deleted.is_(False)).all()

    @classmethod
    def get_account_project_id_by_package_id(cls, package_id: int) -> int | None:
        """Return only the account_project_id for a given package id."""
        result = db.session.query(cls.account_project_id).filter(cls.id == package_id).scalar()
        return result

    @classmethod
    def exists_for_work_and_type(cls, account_project_work_id: int, type_id: int) -> bool:
        """Return True if a package of the given type exists (and is not deleted) for the account project work."""
        return db.session.query(
            cls.query.filter_by(
                account_project_work_id=account_project_work_id,
                type_id=type_id,
                is_deleted=False
            ).exists()
        ).scalar()

    @classmethod
    def exists_for_project_report(cls, project_report_id: int) -> bool:
        """Return True if a package already exists for the given project report obligation."""
        return db.session.query(
            cls.query.filter_by(project_report_id=project_report_id).exists()
        ).scalar()

    @classmethod
    def get_by_project_report_id(cls, project_report_id: int):
        """Return the package linked to the given project report obligation, if any."""
        return cls.query.filter_by(project_report_id=project_report_id).first()

    @classmethod
    def exists_for_account_project_and_type(cls, account_project_id: int, type_id: int) -> bool:
        """Return True if a package of the given type already exists for the account project.

        Used for phase-scoped package types that are not tied to a specific work
        (``account_project_work_id`` is null).
        """
        return db.session.query(
            cls.query.filter_by(
                account_project_id=account_project_id,
                type_id=type_id,
                is_deleted=False
            ).exists()
        ).scalar()
