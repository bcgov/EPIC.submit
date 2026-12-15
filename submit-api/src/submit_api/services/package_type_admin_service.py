"""Administration service for package types: listing, lookups and guarded updates."""
from __future__ import annotations

from collections import defaultdict
from typing import Any

from flask import current_app
from sqlalchemy import func

from submit_api.enums.package_type import MANAGEMENT_PLAN_RELATED_TYPES, PackageApprovalType
from submit_api.exceptions import BadRequestError, ResourceExistsError, ResourceNotFoundError
from submit_api.models import Item, ItemType, Package, PackageItemType, PackageType, TrackPhase, db
from submit_api.services.item_type_admin_service import ItemTypeAdminService
from submit_api.services.package_type_service import PackageTypeService
from submit_api.services.track_phase_admin_service import TrackPhaseAdminService


PHASE_FIELDS = ('ea_act_name', 'work_type_name', 'phase_name')
MANDATORY_SYNC_WARNING = (
    'Works already in the phase get this package the next time EPIC.submit updates from EPIC.track.'
)
SCALAR_FIELDS = (
    ('package_type_title', 'title'),
    ('phase_label', 'phase_label'),
    ('mandatory', 'mandatory'),
    ('success_message', 'success_message'),
)


class PackageTypeAdminService:
    """Reads and updates package types for the configuration screens."""

    @classmethod
    def list_package_types(cls) -> list[dict[str, Any]]:
        """Return every package type with phase names, flags and usage counts."""
        package_counts = dict(
            db.session.query(Package.type_id, func.count(Package.id)).group_by(Package.type_id).all()
        )
        item_counts = dict(
            db.session.query(PackageItemType.package_type_id, func.count(PackageItemType.item_type_id))
            .group_by(PackageItemType.package_type_id).all()
        )
        package_types = PackageType.query.order_by(PackageType.name, PackageType.id).all()
        return [
            {
                **cls._summary(package_type),
                'package_count': package_counts.get(package_type.id, 0),
                'item_type_count': item_counts.get(package_type.id, 0),
            }
            for package_type in package_types
        ]

    @classmethod
    def get_package_type(cls, package_type_id: int) -> dict[str, Any]:
        """Return a package type with its ordered item types and what is locked."""
        package_type = cls._get_or_404(package_type_id)
        links = (
            PackageItemType.query.filter_by(package_type_id=package_type.id)
            .order_by(PackageItemType.sort_order, PackageItemType.item_type_id).all()
        )
        item_types = {
            item['id']: item
            for item in ItemTypeAdminService.describe(
                ItemType.query.filter(ItemType.id.in_([link.item_type_id for link in links])).all()
            )
        }
        in_use = cls._item_type_ids_in_use(package_type.id)
        package_count = cls._package_count(package_type.id)
        return {
            **cls._summary(package_type),
            'package_count': package_count,
            'item_type_count': len(links),
            'locked': package_count > 0,
            'item_types_fixed': package_type.name in MANAGEMENT_PLAN_RELATED_TYPES,
            'item_types': [
                {
                    **item_types[link.item_type_id],
                    'is_required': link.is_required,
                    'sort_order': link.sort_order,
                    'in_use': link.item_type_id in in_use,
                }
                for link in links if link.item_type_id in item_types
            ],
        }

    @classmethod
    def get_lookups(cls) -> dict[str, Any]:
        """Return the EA Act, work type and phase tree plus the item types a package type can use."""
        phases = (
            TrackPhase.query
            .filter(
                TrackPhase.is_active.is_(True), TrackPhase.is_deleted.is_(False),
                TrackPhase.ea_act_name.isnot(None), TrackPhase.work_type_name.isnot(None),
            )
            .order_by(TrackPhase.ea_act_name, TrackPhase.work_type_name, TrackPhase.sort_order, TrackPhase.id)
            .all()
        )
        impact = TrackPhaseAdminService.impact_by_phase()
        tree: dict[str, dict[str, list[dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
        for phase in phases:
            tree[phase.ea_act_name][phase.work_type_name].append(
                TrackPhaseAdminService.serialize(phase, impact.get(phase.id))
            )
        return {
            'ea_acts': [
                {
                    'name': ea_act,
                    'work_types': [{'name': work_type, 'phases': items} for work_type, items in work_types.items()],
                }
                for ea_act, work_types in tree.items()
            ],
            'item_types': ItemTypeAdminService.list_item_types(),
            'approval_types': [approval_type.value for approval_type in PackageApprovalType],
        }

    @classmethod
    def update_package_type(cls, package_type_id: int, data: dict[str, Any]) -> dict[str, Any]:
        """Apply a partial update, refusing changes that would affect packages that already exist."""
        package_type = cls._get_or_404(package_type_id)
        if data.get('package_type_name') not in (None, package_type.name):
            raise BadRequestError('The package type name cannot be changed.')

        locked = cls._package_count(package_type.id) > 0
        was_mandatory = package_type.mandatory
        warnings: list[str] = []
        committed = False
        try:
            cls._apply_scalar_fields(package_type, data, locked)
            cls._apply_phases(package_type, data, locked)
            if 'item_types' in data:
                cls._apply_item_types(package_type, data['item_types'])
                if locked:
                    warnings.append('Existing packages keep the items they were created with.')
            if data.get('mandatory') and not was_mandatory:
                warnings.append(MANDATORY_SYNC_WARNING)
            warnings.extend(cls._phase_warnings(package_type))
            db.session.add(package_type)
            db.session.commit()
            committed = True
        finally:
            if not committed:
                db.session.rollback()

        current_app.logger.info(f"Updated package type {package_type.id} ({package_type.name})")
        return {**cls.get_package_type(package_type.id), 'warnings': warnings}

    @classmethod
    def _apply_scalar_fields(cls, package_type: PackageType, data: dict[str, Any], locked: bool) -> None:
        """Apply simple field changes; approval type and versioning are fixed once packages exist."""
        if 'approval_type' in data:
            approval_type = PackageApprovalType[data['approval_type']] if data['approval_type'] else None
            cls._guard(locked and approval_type != package_type.approval_type, 'approval type')
            package_type.approval_type = approval_type
        if 'versioning_enabled' in data:
            cls._guard(locked and data['versioning_enabled'] != package_type.versioning_enabled, 'versioning setting')
            package_type.versioning_enabled = data['versioning_enabled']
        for field, column in SCALAR_FIELDS:
            if field in data:
                setattr(package_type, column, data[field])

    @classmethod
    def _apply_phases(cls, package_type: PackageType, data: dict[str, Any], locked: bool) -> None:
        """Change the phase range, only while no package uses the package type."""
        if not all(data.get(field) for field in PHASE_FIELDS):
            return
        try:
            start_phase, end_phase = PackageTypeService._resolve_phases(data)  # pylint: disable=protected-access
        except ValueError as err:
            raise BadRequestError(str(err)) from err

        if (start_phase.id, end_phase.id) == (package_type.start_phase_id, package_type.end_phase_id):
            return
        cls._guard(locked, 'phase range')
        if None not in (start_phase.sort_order, end_phase.sort_order) and end_phase.sort_order < start_phase.sort_order:
            raise BadRequestError('The end phase cannot come before the start phase.')

        duplicate = PackageType.find_by_name_and_phases(package_type.name, start_phase.id, end_phase.id)
        if duplicate and duplicate.id != package_type.id:
            raise ResourceExistsError(f"A '{package_type.name}' package type already exists for that phase range.")
        PackageTypeService.ensure_no_phase_overlap(
            package_type.name, start_phase.id, end_phase.id, exclude_id=package_type.id
        )
        package_type.start_phase = start_phase
        package_type.end_phase = end_phase

    @classmethod
    def _apply_item_types(cls, package_type: PackageType, requested: list[dict[str, Any]]) -> None:
        """Replace the item type list in order, refusing to drop item types that packages already hold."""
        requested_ids = [entry['item_type_id'] for entry in requested]
        if len(requested_ids) != len(set(requested_ids)):
            raise BadRequestError('An item type can only be added once.')
        known = {item_type.id for item_type in ItemType.query.filter(ItemType.id.in_(requested_ids)).all()}
        if known != set(requested_ids):
            raise BadRequestError(f"Item type(s) not found: {sorted(set(requested_ids) - known)}")

        current = {link.item_type_id: link for link in PackageItemType.get_by_package_type_id(package_type.id)}
        cls._guard_fixed_item_types(package_type, current, requested)
        removed = set(current) - set(requested_ids)
        blocked = removed & cls._item_type_ids_in_use(package_type.id)
        if blocked:
            names = sorted(item_type.name for item_type in ItemType.query.filter(ItemType.id.in_(blocked)).all())
            raise ResourceExistsError(
                f"Item type(s) {', '.join(names)} cannot be removed because packages already contain them."
            )

        for item_type_id in removed:
            db.session.delete(current[item_type_id])
        for position, entry in enumerate(requested, start=1):
            link = current.get(entry['item_type_id'])
            if link is None:
                link = PackageItemType(package_type_id=package_type.id, item_type_id=entry['item_type_id'])
            link.sort_order = position
            link.is_required = entry.get('is_required', True)
            db.session.add(link)

    @staticmethod
    def _guard_fixed_item_types(package_type: PackageType, current: dict[int, PackageItemType], requested) -> None:
        """Management Plan and IEM keep their item types: their submission flow is coded around them."""
        if package_type.name not in MANAGEMENT_PLAN_RELATED_TYPES or not current:
            return
        wanted = {entry['item_type_id']: entry.get('is_required', True) for entry in requested}
        existing = {item_type_id: link.is_required for item_type_id, link in current.items()}
        if wanted != existing:
            raise ResourceExistsError(
                f"The item types of the '{package_type.name}' package type are fixed because its submission flow "
                'is coded in the application. Only their order can change.'
            )

    @staticmethod
    def _phase_warnings(package_type: PackageType) -> list[str]:
        """Warn about phases that do not accept submissions, which hides the package type."""
        phases = {phase.id: phase for phase in (package_type.start_phase, package_type.end_phase) if phase}
        return [
            f"Submissions are off for {phase.display_name or phase.name}, "
            "so proponents won't see this package type there yet. "
            'Turn them on in the Phases tab when the package type is ready.'
            for phase in phases.values() if not phase.enable_submit
        ]

    @staticmethod
    def _guard(condition: bool, what: str) -> None:
        """Raise a 409 when a locked setting would change."""
        if condition:
            raise ResourceExistsError(f'The {what} cannot be changed because packages already use this package type.')

    @staticmethod
    def _summary(package_type: PackageType) -> dict[str, Any]:
        """Return the scalar view of a package type including phase names."""
        start, end = package_type.start_phase, package_type.end_phase
        return {
            'id': package_type.id,
            'name': package_type.name,
            'title': package_type.title,
            'ea_act_name': start.ea_act_name if start else None,
            'work_type_name': start.work_type_name if start else None,
            'phase_name': (start.display_name or start.name) if start else None,
            'end_phase_name': (end.display_name or end.name) if end else None,
            'start_phase_id': package_type.start_phase_id,
            'end_phase_id': package_type.end_phase_id,
            'start_phase_enable_submit': start.enable_submit if start else None,
            'end_phase_enable_submit': end.enable_submit if end else None,
            'phase_label': package_type.phase_label,
            'approval_type': package_type.approval_type.value if package_type.approval_type else None,
            'versioning_enabled': package_type.versioning_enabled,
            'mandatory': package_type.mandatory,
            'success_message': package_type.success_message,
        }

    @staticmethod
    def _package_count(package_type_id: int) -> int:
        """Return how many packages were created from the package type."""
        return db.session.query(func.count(Package.id)).filter(Package.type_id == package_type_id).scalar() or 0

    @staticmethod
    def _item_type_ids_in_use(package_type_id: int) -> set[int]:
        """Return the item types that packages of this package type already contain."""
        rows = (
            db.session.query(Item.type_id)
            .join(Package, Package.id == Item.package_id)
            .filter(Package.type_id == package_type_id)
            .distinct().all()
        )
        return {row[0] for row in rows}

    @staticmethod
    def _get_or_404(package_type_id: int) -> PackageType:
        """Return the package type or raise a 404."""
        package_type = PackageType.find_by_id(package_type_id)
        if not package_type:
            raise ResourceNotFoundError(f'Package type with id {package_type_id} not found.')
        return package_type
