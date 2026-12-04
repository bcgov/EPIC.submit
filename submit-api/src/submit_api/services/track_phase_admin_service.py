"""Administration service for the phases that Submit accepts submissions for."""
from __future__ import annotations

from collections import defaultdict
from typing import Any

from flask import current_app
from sqlalchemy import func

from submit_api.exceptions import ResourceNotFoundError
from submit_api.models import PackageType, TrackPhase, TrackWork, db


class TrackPhaseAdminService:
    """Lists phases with what depends on them and turns submissions on or off for a phase."""

    @classmethod
    def list_phases(cls) -> list[dict[str, Any]]:
        """Return the active phases with how many works are in them and how many package types use them."""
        phases = (
            TrackPhase.query
            .filter(TrackPhase.is_active.is_(True), TrackPhase.is_deleted.is_(False))
            .order_by(TrackPhase.ea_act_name, TrackPhase.work_type_name, TrackPhase.sort_order, TrackPhase.id)
            .all()
        )
        impact = cls.impact_by_phase()
        return [cls.serialize(phase, impact.get(phase.id)) for phase in phases]

    @classmethod
    def set_enable_submit(cls, phase_id: int, enable_submit: bool) -> dict[str, Any]:
        """Turn submissions on or off for a phase; setting the current value changes nothing."""
        phase = TrackPhase.find_by_id(phase_id)
        if not phase or phase.is_deleted:
            raise ResourceNotFoundError(f'Phase with id {phase_id} not found.')

        if phase.enable_submit != enable_submit:
            phase.enable_submit = enable_submit
            db.session.add(phase)
            db.session.commit()
            current_app.logger.info(f"Submissions {'enabled' if enable_submit else 'disabled'} for phase {phase.id}")
        return cls.serialize(phase, cls.impact_by_phase().get(phase.id))

    @classmethod
    def impact_by_phase(cls) -> dict[int, dict[str, int]]:
        """Return, per phase, the active works currently in it and the package types whose range includes it."""
        work_counts = dict(
            db.session.query(TrackWork.current_phase_id, func.count(TrackWork.id))
            .filter(
                TrackWork.current_phase_id.isnot(None),
                TrackWork.is_active.is_(True),
                TrackWork.is_deleted.is_(False),
            )
            .group_by(TrackWork.current_phase_id).all()
        )
        package_types = db.session.query(PackageType.id, PackageType.start_phase_id, PackageType.end_phase_id).all()
        return cls.fold_impact(work_counts, package_types)

    @staticmethod
    def fold_impact(
        work_counts: dict[int, int], package_types: list[tuple[int, int | None, int | None]]
    ) -> dict[int, dict[str, int]]:
        """Combine work counts and package type ranges; a package type counts once per phase it covers."""
        type_ids: dict[int, set[int]] = defaultdict(set)
        for package_type_id, start_phase_id, end_phase_id in package_types:
            for phase_id in (start_phase_id, end_phase_id):
                if phase_id is not None:
                    type_ids[phase_id].add(package_type_id)
        return {
            phase_id: {
                'work_count': work_counts.get(phase_id, 0),
                'package_type_count': len(type_ids.get(phase_id, ())),
            }
            for phase_id in set(work_counts) | set(type_ids)
        }

    @staticmethod
    def serialize(phase: TrackPhase, impact: dict[str, int] | None) -> dict[str, Any]:
        """Return the admin view of a phase."""
        impact = impact or {}
        return {
            'id': phase.id,
            'name': phase.name,
            'display_name': phase.display_name,
            'label': phase.display_name or phase.name,
            'ea_act_name': phase.ea_act_name,
            'work_type_name': phase.work_type_name,
            'sort_order': phase.sort_order,
            'enable_submit': phase.enable_submit,
            'work_count': impact.get('work_count', 0),
            'package_type_count': impact.get('package_type_count', 0),
        }
