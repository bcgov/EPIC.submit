"""Submission package type model class.

Manages the package types
"""
from __future__ import annotations

from typing import Iterable

from sqlalchemy import Column, Enum, ForeignKey
from sqlalchemy.orm import relationship

from .base_model import BaseModel
from .db import db
from .package_type_phase_mapping import PackageTypePhaseMapping
from .track_phase import TrackPhase
from ..enums.package_type import REPORT_RELATED_TYPES, PackageApprovalType
from ..exceptions import BadRequestError


class PackageType(BaseModel):
    """Definition of the package type entity.

    A package type is submittable while a work's current phase is one of its mapped phases (see
    ``package_type_phase_mapping``): the start phase, the end phase or any phase between them.
    Phase-less package types (e.g. Management Plan) have no mapped phases.

    The name is not unique. Same-name package types must not share a phase, so a name plus a phase identifies a
    package type. Never identify a package type by id across environments.
    """

    __tablename__ = 'package_types'

    id = Column(db.Integer, primary_key=True, autoincrement=True)
    name = Column(db.String(255), nullable=False)
    title = Column(
        db.String(255), nullable=True,
        comment="Display title for the package type"
    )
    phase_label = Column(
        db.String(255), nullable=True,
        comment="Text shown to the proponent for the phase range, e.g. Pre-EA/Early Engagement"
    )
    approval_type = Column(Enum(PackageApprovalType), nullable=True)
    versioning_enabled = Column(
        db.Boolean, nullable=False, default=True,
        comment="Whether this package type supports versioning"
    )
    mandatory = Column(
        db.Boolean, nullable=False, default=False,
        comment="Whether this package type must be created by the system"
    )
    success_message = Column(
        db.Text, nullable=True,
        comment="Success message to display to user after submission"
    )
    non_work_package_map_id = Column(
        db.Integer, ForeignKey('non_work_package_map.id'), nullable=True,
        comment="Non-work package map entry (e.g. Management Plan, Report) packages of this type belong to "
                "when not tied to a work"
    )
    non_work_package_map = relationship(
        'NonWorkPackageMap', foreign_keys=[non_work_package_map_id], lazy='joined'
    )
    phase_mappings = relationship(
        PackageTypePhaseMapping, back_populates='package_type', cascade='all, delete-orphan', lazy='selectin'
    )
    item_types = relationship('ItemType', secondary='package_item_types', back_populates='package_types')

    @property
    def ordered_phase_mappings(self) -> list[PackageTypePhaseMapping]:
        """Return the phase mappings in workflow order."""
        return sorted(
            self.phase_mappings,
            key=lambda mapping: (mapping.phase.sort_order if mapping.phase.sort_order is not None else 0,
                                 mapping.phase_id)
        )

    @property
    def phases(self) -> list[TrackPhase]:
        """Return the mapped phases in workflow order."""
        return [mapping.phase for mapping in self.ordered_phase_mappings]

    @property
    def phase_ids(self) -> set[int]:
        """Return the ids of the mapped phases."""
        return {mapping.phase_id for mapping in self.phase_mappings}

    @property
    def start_phase(self) -> TrackPhase | None:
        """Return the phase flagged as the start, or None for a phase-less package type."""
        return next((mapping.phase for mapping in self.phase_mappings if mapping.is_start), None)

    @property
    def end_phase(self) -> TrackPhase | None:
        """Return the phase flagged as the end, or None for a phase-less package type."""
        return next((mapping.phase for mapping in self.phase_mappings if mapping.is_end), None)

    @property
    def is_named_submission(self) -> bool:
        """Return True when the proponent names each package of this type and adds a description.

        Every approval type A package type works like Additional Information, versioned or not and mandatory or
        not. The report types are type A as well, but they have their own submission flow.
        """
        return self.approval_type == PackageApprovalType.A and self.name not in REPORT_RELATED_TYPES

    @property
    def locks_on_acknowledgement(self) -> bool:
        """Return True when acknowledging a package of this type locks it.

        Acknowledgement is the final review action for approval types A and B. Open update requests are
        withdrawn and answered ones accepted, and staff can no longer send an update request, so the
        proponent cannot reopen the package. Type C keeps its requests until approval.
        """
        return self.approval_type in (PackageApprovalType.A, PackageApprovalType.B)

    @property
    def has_phase(self) -> bool:
        """Return True if the package type is mapped to at least one phase."""
        return bool(self.phase_mappings)

    def matches_phase(self, phase_id: int | None) -> bool:
        """Return True if phase_id is one of this package type's mapped phases."""
        return phase_id is not None and phase_id in self.phase_ids

    def set_phases(self, phases: Iterable[TrackPhase]) -> None:
        """Map the package type to the given phases.

        The earliest phase by sort order becomes the start and the latest becomes the end; a single phase is
        both. Existing rows are reused so a phase that stays mapped is not deleted and re-inserted. An empty
        collection makes the package type phase-less.
        """
        ordered = sorted({phase.id: phase for phase in phases}.values(),
                         key=lambda phase: (phase.sort_order if phase.sort_order is not None else 0, phase.id))
        existing = {mapping.phase_id: mapping for mapping in self.phase_mappings}
        self._clear_saved_flags()
        kept: list[PackageTypePhaseMapping] = []
        for index, phase in enumerate(ordered):
            mapping = existing.get(phase.id) or PackageTypePhaseMapping(phase_id=phase.id, phase=phase)
            mapping.is_start = index == 0
            mapping.is_end = index == len(ordered) - 1
            kept.append(mapping)
        self.phase_mappings = kept

    def _clear_saved_flags(self) -> None:
        """Clear the start and end flags of the saved mappings and write that to the database.

        The database allows one start and one end row per package type, and an UPDATE that moves a flag to
        another row would collide with the row still holding it. Clearing first avoids that.
        """
        saved = [mapping for mapping in self.phase_mappings if mapping.id is not None]
        if not saved:
            return
        for mapping in saved:
            mapping.is_start = False
            mapping.is_end = False
        db.session.flush()

    @classmethod
    def find_by_name(cls, name: str):
        """Return the first model with this name.

        Names are not unique: the same name can appear on several rows with different phases, and
        this returns an arbitrary one of them. Use ``find_unique_by_name`` when only one row may exist, or
        ``find_by_name_and_phase_ids`` / ``find_for_work_phase`` when the phases are known.
        """
        return cls.query.filter_by(name=name).first()

    @classmethod
    def find_all_by_name(cls, name: str) -> list[PackageType]:
        """Return every package type with this name, ordered by id."""
        return cls.query.filter_by(name=name).order_by(cls.id).all()

    @classmethod
    def find_unique_by_name(cls, name: str):
        """Return the only package type with this name, or None when there is none.

        Raises BadRequestError when several rows share the name, so callers never create data on an
        arbitrarily chosen row.
        """
        matches = cls.find_all_by_name(name)
        if len(matches) > 1:
            raise BadRequestError(
                f"Package type '{name}' is ambiguous: {len(matches)} package types share this name. "
                "Specify the phase."
            )
        return matches[0] if matches else None

    @classmethod
    def find_for_work_phase(cls, name: str, phase_id: int | None) -> list[PackageType]:
        """Return the package types with this name that are mapped to phase_id."""
        if phase_id is None:
            return []
        return cls.query.join(PackageTypePhaseMapping).filter(
            cls.name == name, PackageTypePhaseMapping.phase_id == phase_id
        ).order_by(cls.id).all()

    @classmethod
    def find_overlapping(
        cls, name: str, phase_ids: Iterable[int], exclude_id: int | None = None
    ) -> list[PackageType]:
        """Return same-name package types that share at least one phase with phase_ids.

        An exact duplicate of the phase set is included. An empty set has no phases to share, so it never
        overlaps anything.
        """
        phase_ids = {phase_id for phase_id in phase_ids if phase_id is not None}
        if not phase_ids:
            return []
        query = cls.query.join(PackageTypePhaseMapping).filter(
            cls.name == name, PackageTypePhaseMapping.phase_id.in_(phase_ids)
        )
        if exclude_id is not None:
            query = query.filter(cls.id != exclude_id)
        return query.distinct().order_by(cls.id).all()

    @classmethod
    def find_by_name_and_phase_ids(cls, name: str, phase_ids: Iterable[int]):
        """Return the package type with this name whose mapped phases are exactly phase_ids.

        An empty set matches the phase-less package type with that name.
        """
        wanted = {phase_id for phase_id in phase_ids if phase_id is not None}
        return next((package_type for package_type in cls.find_all_by_name(name)
                     if package_type.phase_ids == wanted), None)

    @classmethod
    def find_by_phase_id(cls, phase_id: int):
        """Return all package types mapped to phase_id, ordered by id.

        Returns an empty list when the phase does not have ``enable_submit`` turned on, since Submit
        does not accept submissions for such a phase.
        """
        phase = TrackPhase.find_by_id(phase_id)
        if not phase or not phase.enable_submit:
            return []
        return cls.query.join(PackageTypePhaseMapping).filter(
            PackageTypePhaseMapping.phase_id == phase_id
        ).order_by(cls.id).all()
