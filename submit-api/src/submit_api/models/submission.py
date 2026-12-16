"""Submission model class.

Manages the submission
"""
from __future__ import annotations

import enum
from datetime import UTC, date, datetime, tzinfo

from sqlalchemy import Column, Enum, ForeignKey, Index

from .base_model import BaseModel
from .db import db
from .item import Item
from .submitted_document import VirusScanResult
from ..enums.package_type import PackageApprovalType


class SubmissionType(enum.Enum):
    """Enum for submission type."""

    FORM = 'FORM'
    DOCUMENT = 'DOCUMENT'
    BUSINESS_DATA = 'BUSINESS_DATA'


class SubmissionStatus(enum.Enum):
    """Enum for submission status."""

    SUBMITTED = 'SUBMITTED'
    REJECTED = 'REJECTED'
    APPROVED = 'APPROVED'
    PENDING = 'PENDING'
    VERIFIED = 'VERIFIED'
    ACKNOWLEDGED = 'ACKNOWLEDGED'
    REVISION_REQUIRED = 'REVISION_REQUIRED'


# Smaller values appear first; use 0 for the main file and larger values for
# supporting files or other document groups.
MAIN_DOCUMENT_SORT_ORDER = 0
SUPPORTING_DOCUMENT_SORT_ORDER = 1


# Declarative transition map:
# For each PackageApprovalType, defines which statuses are valid
# and what the only allowed "next" status is from each state.
ALLOWED_TRANSITIONS: dict[PackageApprovalType, dict[SubmissionStatus, set[SubmissionStatus]]] = {
    PackageApprovalType.A: {
        SubmissionStatus.SUBMITTED: {SubmissionStatus.VERIFIED},
        SubmissionStatus.VERIFIED: {SubmissionStatus.SUBMITTED},
    },
    PackageApprovalType.B: {
        SubmissionStatus.SUBMITTED: {SubmissionStatus.VERIFIED},
        # Type B adds a second staff step: a verified document can be
        # acknowledged (Compliance Self-Report main report) or reverted.
        SubmissionStatus.VERIFIED: {SubmissionStatus.SUBMITTED, SubmissionStatus.ACKNOWLEDGED},
    },
    PackageApprovalType.C: {
        SubmissionStatus.SUBMITTED: {SubmissionStatus.VERIFIED},
        SubmissionStatus.VERIFIED: {SubmissionStatus.SUBMITTED},
    },
}


def effective_submission_date(submission, *, upload_timezone: tzinfo | None = None) -> date | None:
    """Return the date a submission counts as submitted.

    EAO-uploaded documents use the date the EAO received them; every other document
    uses the date it was uploaded, in upload_timezone when supplied.
    """
    received = getattr(submission, 'received_date', None)
    if isinstance(received, date) and not isinstance(received, datetime):
        return received
    created = getattr(submission, 'created_date', None)
    if not isinstance(created, datetime):
        return None
    if upload_timezone is not None:
        if created.tzinfo is None:
            created = created.replace(tzinfo=UTC)
        created = created.astimezone(upload_timezone)
    return created.date()


def is_virus_rejected(submission) -> bool:
    """Return whether the virus scan rejected the submission's document.

    A rejected document is treated as if it did not exist: it takes no part in
    verification and never holds a package back from acknowledgement.
    """
    document = getattr(submission, 'submitted_document', None)
    return getattr(document, 'virus_scan_result', None) == VirusScanResult.REJECTED.value


class Submission(BaseModel):
    """Definition of the submission entity."""

    __tablename__ = 'submissions'

    id = Column(db.Integer, primary_key=True, autoincrement=True)
    submitted_form_id = Column(db.Integer, ForeignKey('submitted_forms.id'), nullable=True)
    item_id = Column(db.Integer, ForeignKey('items.id', ondelete='CASCADE'), nullable=False)
    type = Column(Enum(SubmissionType, name='submissiontype'), nullable=False)
    report_group_id = Column(db.Integer, ForeignKey("report_submission_groups.id"), index=True)
    submitted_document_id = Column(db.Integer, ForeignKey('submitted_documents.id'), nullable=True)
    submitted_form = db.relationship('SubmittedForm', foreign_keys=[submitted_form_id], lazy='joined')
    submitted_document = db.relationship('SubmittedDocument', foreign_keys=[submitted_document_id], lazy='joined')
    item = db.relationship('Item', foreign_keys=[item_id], lazy='joined', back_populates='submissions')
    created_by = Column(db.String, ForeignKey('users.auth_guid', name='submissions_created_by_fkey'), nullable=False)
    submitted_by_user = db.relationship('User', foreign_keys=[created_by], lazy='joined')
    major_version = Column(db.Integer, nullable=False, default=1)
    minor_version = Column(db.Integer, nullable=False, default=1)
    active = Column(db.Boolean, nullable=False, default=True)
    deleted = Column(db.Boolean, nullable=False, default=False)
    status = Column(
        Enum(SubmissionStatus, name='submissiontypestatus'),
        nullable=True,
        default=SubmissionStatus.PENDING
    )
    is_updated = Column(db.Boolean, nullable=False, default=False, comment="Whether the submission has been updated")
    # Smaller values show first; reserve 0 for the main document.
    sort_order = Column(
        db.Integer,
        nullable=False,
        default=SUPPORTING_DOCUMENT_SORT_ORDER,
        server_default='1'
    )
    root_submission_id = Column(db.Integer, ForeignKey('submissions.id'),
                                nullable=True)  # the base or root id of submisison
    is_eao_uploaded = Column(
        db.Boolean, nullable=False, default=False, server_default=db.false(),
        comment="Whether EAO staff uploaded the document on behalf of the Regulated Party"
    )
    received_date = Column(
        db.Date, nullable=True,
        comment="Date the EAO received an EAO-uploaded document; shown as Date Submitted"
    )

    Index('idx_submissions_type_item_id', type, item_id)

    @property
    def version(self):
        """Return version."""
        return f'{self.major_version}.{self.minor_version}'

    @property
    def effective_date(self):
        """Return the date the document counts as submitted (received date, else upload date)."""
        return effective_submission_date(self)

    @classmethod
    def find_latest_by_type_and_item_id(cls, item_id: int, submission_type: SubmissionType):
        """Return model by item id."""
        return cls.query.filter_by(
            item_id=item_id,
            type=submission_type,
            active=True,
            deleted=False
        ).order_by(cls.created_date.desc()).first()

    @classmethod
    def find_all_versions(cls, root_submission_id: int, package_id: int = None):
        """Fetch all versions of a submission given its root submission ID, excluding PENDING.

        If package_id is provided, only returns versions belonging to that package.
        """
        query = (cls.query
                 .filter_by(root_submission_id=root_submission_id, deleted=False)
                 .filter(cls.status != SubmissionStatus.PENDING))

        if package_id:
            query = query.join(Item, Item.id == cls.item_id).filter(Item.package_id == package_id)

        return query.order_by(cls.major_version.desc(), cls.minor_version.desc()).all()
