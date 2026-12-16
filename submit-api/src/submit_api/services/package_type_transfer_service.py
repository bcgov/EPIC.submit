"""Export and import of package type configurations between environments.

The export identifies the package type, its phases and its item types by name. The import resolves those
names in the target environment, so database ids never travel between environments.
"""
from __future__ import annotations

from typing import Any

from flask import current_app

from submit_api.enums.package_type import PackageApprovalType
from submit_api.exceptions import BadRequestError
from submit_api.models import ItemType, PackageItemType, PackageType, db
from submit_api.models.item_type import SubmissionMethod
from submit_api.schemas.package_type_transfer import EXPORT_FORMAT, EXPORT_VERSION
from submit_api.services.item_type_admin_service import BUILT_IN_LAYOUT_ITEM_TYPES, ItemTypeAdminService
from submit_api.services.package_type_admin_service import MANDATORY_SYNC_WARNING, PackageTypeAdminService
from submit_api.services.package_type_service import PackageTypeService


# Package type fields compared and copied by an import: (export key, model attribute).
TRANSFER_FIELDS = (
    ('title', 'title'),
    ('phase_label', 'phase_label'),
    ('approval_type', 'approval_type'),
    ('versioning_enabled', 'versioning_enabled'),
    ('mandatory', 'mandatory'),
    ('success_message', 'success_message'),
)


class PackageTypeTransferService:
    """Builds export files and applies them, with a dry run that changes nothing."""

    @classmethod
    def export_package_type(cls, package_type_id: int) -> dict[str, Any]:
        """Return the configuration of a package type without database ids."""
        package_type = PackageTypeAdminService._get_or_404(package_type_id)  # pylint: disable=protected-access
        links = (
            PackageItemType.query.filter_by(package_type_id=package_type.id)
            .order_by(PackageItemType.sort_order, PackageItemType.item_type_id).all()
        )
        item_types = {
            item_type.id: item_type
            for item_type in ItemType.query.filter(ItemType.id.in_([link.item_type_id for link in links])).all()
        }
        return {
            'format': EXPORT_FORMAT,
            'version': EXPORT_VERSION,
            'package_type': {
                'name': package_type.name,
                **{key: cls._model_value(package_type, attribute) for key, attribute in TRANSFER_FIELDS},
                'phase_range': cls._phase_range(package_type),
                'item_types': [
                    cls._export_item_type(item_types[link.item_type_id], link.is_required)
                    for link in links if link.item_type_id in item_types
                ],
            },
        }

    @classmethod
    def import_package_type(cls, data: dict[str, Any], dry_run: bool) -> dict[str, Any]:
        """Create or update the package type described by an export file.

        Runs in a savepoint: a dry run reports what would change and rolls everything back.
        """
        savepoint = db.session.begin_nested()
        applied = False
        try:
            result = cls._apply(data['package_type'])
            applied = True
        finally:
            if not applied:
                savepoint.rollback()
        if dry_run:
            savepoint.rollback()
            result['package_type']['id'] = None
        else:
            savepoint.commit()
            db.session.commit()
            current_app.logger.info(
                f"Imported package type {result['package_type']['id']} ({result['package_type']['name']}): "
                f"{result['action']}"
            )
        return {**result, 'dry_run': dry_run}

    @classmethod
    def _apply(cls, config: dict[str, Any]) -> dict[str, Any]:
        """Apply the configuration in the current transaction and describe what changed."""
        phases = cls._resolve_phase_range(config.get('phase_range'))
        item_type_results, links = cls._apply_item_types(config['item_types'])

        phase_ids = {phase.id for phase in phases}
        package_type = PackageType.find_by_name_and_phase_ids(config['name'], phase_ids)
        PackageTypeService.ensure_no_phase_overlap(
            config['name'], phase_ids, exclude_id=package_type.id if package_type else None
        )
        warnings: list[str] = []
        created = package_type is None
        if created:
            package_type = cls._new_package_type(config, phases)
            changes = ['New package type.']
            was_mandatory = False
            locked = False
        else:
            locked = PackageTypeAdminService._package_count(package_type.id) > 0  # pylint: disable=protected-access
            was_mandatory = package_type.mandatory
            changes = cls._field_changes(package_type, config)
            cls._apply_fields(package_type, config, locked)

        before = cls._link_summary(package_type.id)
        PackageTypeAdminService._apply_item_types(package_type, links)  # pylint: disable=protected-access
        db.session.flush()
        after = cls._link_summary(package_type.id)
        if before != after:
            changes.append('Item types: ' + ', '.join(after) + '.')
            if locked and not created:
                warnings.append('Existing packages keep the items they were created with.')

        if config['mandatory'] and not was_mandatory:
            warnings.append(MANDATORY_SYNC_WARNING)
        warnings.extend(PackageTypeAdminService._phase_warnings(package_type))  # pylint: disable=protected-access
        warnings.extend(
            f"{item['name']} keeps its built-in upload layout. The layout in the file wasn't used."
            for item in item_type_results if item['action'] == 'layout_kept'
        )

        return {
            'action': cls._action(
                created, bool(changes) or any(item['action'] != 'unchanged' for item in item_type_results)),
            'package_type': {
                'id': package_type.id,
                'name': package_type.name,
                'title': package_type.title,
                'phase_range': cls._phase_range(package_type),
            },
            'changes': changes,
            'item_types': item_type_results,
            'warnings': warnings,
        }

    @staticmethod
    def _action(created: bool, changed: bool) -> str:
        """Summarize the import as created, updated or unchanged."""
        if created:
            return 'created'
        return 'updated' if changed else 'unchanged'

    @staticmethod
    def _resolve_phase_range(phase_range: dict[str, Any] | None):
        """Resolve the phase names in this environment."""
        if not phase_range:
            return []
        lookup = {'ea_act_name': phase_range['ea_act_name'], 'work_type_name': phase_range['work_type_name']}
        if phase_range.get('phase_names'):
            try:
                return PackageTypeService._resolve_phases(  # pylint: disable=protected-access
                    {**lookup, 'phase_names': phase_range['phase_names']})
            except ValueError as err:
                raise BadRequestError(str(err)) from err
        return PackageTypeTransferService._resolve_legacy_range(lookup, phase_range)

    @staticmethod
    def _resolve_legacy_range(lookup: dict[str, Any], phase_range: dict[str, Any]) -> list:
        """Resolve a version 1 range: a start phase and an optional end phase."""
        try:
            start_phase = PackageTypeService._find_phase(  # pylint: disable=protected-access
                lookup, phase_range['start_phase_name'])
            end_name = phase_range.get('end_phase_name')
            end_phase = (
                PackageTypeService._find_phase(lookup, end_name)  # pylint: disable=protected-access
                if end_name else start_phase
            )
        except ValueError as err:
            raise BadRequestError(str(err)) from err
        if None not in (start_phase.sort_order, end_phase.sort_order) and end_phase.sort_order < start_phase.sort_order:
            raise BadRequestError('The end phase cannot come before the start phase.')
        return [start_phase] if start_phase.id == end_phase.id else [start_phase, end_phase]

    @classmethod
    def _apply_item_types(cls, entries: list[dict[str, Any]]):
        """Create missing item types and apply upload layouts; return per item results and package links."""
        used_folders = ItemTypeAdminService.used_folders_by_item_type()
        results, links = [], []
        for entry in entries:
            item_type, action = cls._apply_item_type(entry, used_folders)
            results.append({'name': item_type.name, 'action': action})
            links.append({'item_type_id': item_type.id, 'is_required': entry['is_required']})
        return results, links

    @staticmethod
    def _apply_item_type(entry: dict[str, Any], used_folders: dict[int, dict[str, Any]]):
        """Match an item type by name, or create it, and apply its upload layout."""
        method = SubmissionMethod(entry['submission_method'])
        config = entry.get('upload_config')
        item_type = ItemType.find_by_name(entry['name'])
        if item_type is None:
            ItemTypeAdminService._ensure_config_allowed(method, config)  # pylint: disable=protected-access
            ItemTypeAdminService.ensure_folders_allowed(entry['name'], config)
            item_type = ItemType(name=entry['name'], submission_method=method, upload_config=config)
            db.session.add(item_type)
            db.session.flush()
            return item_type, 'created'

        if item_type.name in BUILT_IN_LAYOUT_ITEM_TYPES:
            if item_type.submission_method != method:
                raise BadRequestError(
                    f"Item type '{item_type.name}' is {item_type.submission_method.value} in this environment, "
                    f"but the file says {method.value}. Its submission method is coded in the application."
                )
            return item_type, ('layout_kept' if config is not None else 'unchanged')

        method_changed = item_type.submission_method != method
        if not method_changed and config == item_type.upload_config:
            return item_type, 'unchanged'
        if not method_changed:
            ItemTypeAdminService._ensure_config_allowed(method, config)  # pylint: disable=protected-access
            ItemTypeAdminService.ensure_folders_allowed(item_type.name, config)
            ItemTypeAdminService.validate_config_against_documents(
                config, used_folders.get(item_type.id, {}), had_config=item_type.upload_config is not None
            )
            item_type.upload_config = config
            db.session.add(item_type)
            return item_type, 'layout_updated'

        # Refuses the change once submissions exist; a form item type never keeps a layout.
        ItemTypeAdminService.apply_changes(item_type, {
            'submission_method': method.value,
            'upload_config': config if method == SubmissionMethod.DOCUMENT_UPLOAD else None,
        })
        db.session.add(item_type)
        return item_type, 'method_changed'

    @staticmethod
    def _new_package_type(config: dict[str, Any], phases: list) -> PackageType:
        """Add a new package type for the configuration."""
        package_type = PackageType(
            name=config['name'],
            title=config['title'],
            phase_label=config.get('phase_label'),
            mandatory=config['mandatory'],
            approval_type=PackageApprovalType[config['approval_type']] if config.get('approval_type') else None,
            versioning_enabled=config['versioning_enabled'],
            success_message=config.get('success_message'),
        )
        package_type.set_phases(phases)
        db.session.add(package_type)
        db.session.flush()
        return package_type

    @staticmethod
    def _apply_fields(package_type: PackageType, config: dict[str, Any], locked: bool) -> None:
        """Copy the settings, refusing locked changes the same way the edit screen does."""
        PackageTypeAdminService._apply_scalar_fields(package_type, {  # pylint: disable=protected-access
            'package_type_title': config['title'],
            'phase_label': config.get('phase_label'),
            'mandatory': config['mandatory'],
            'success_message': config.get('success_message'),
            'approval_type': config.get('approval_type'),
            'versioning_enabled': config['versioning_enabled'],
        }, locked)
        db.session.add(package_type)

    @classmethod
    def _field_changes(cls, package_type: PackageType, config: dict[str, Any]) -> list[str]:
        """Describe the settings that differ from the file."""
        return [
            f"{key.replace('_', ' ').capitalize()}: {cls._model_value(package_type, attribute)!r} "
            f"→ {config.get(key)!r}."
            for key, attribute in TRANSFER_FIELDS
            if cls._model_value(package_type, attribute) != config.get(key)
        ]

    @staticmethod
    def _model_value(package_type: PackageType, attribute: str):
        """Return a package type value in its export form."""
        value = getattr(package_type, attribute)
        return value.value if isinstance(value, PackageApprovalType) else value

    @staticmethod
    def _link_summary(package_type_id: int) -> list[str]:
        """Return the ordered item types of a package type as readable entries."""
        rows = (
            db.session.query(ItemType.name, PackageItemType.is_required)
            .join(PackageItemType, PackageItemType.item_type_id == ItemType.id)
            .filter(PackageItemType.package_type_id == package_type_id)
            .order_by(PackageItemType.sort_order, PackageItemType.item_type_id).all()
        )
        return [f"{name} ({'required' if is_required else 'optional'})" for name, is_required in rows]

    @staticmethod
    def _phase_range(package_type: PackageType) -> dict[str, Any] | None:
        """Return the phases by name in workflow order, or None for a package type without phases."""
        phases = package_type.phases
        if not phases:
            return None
        return {
            'ea_act_name': phases[0].ea_act_name,
            'work_type_name': phases[0].work_type_name,
            'phase_names': [phase.display_name or phase.name for phase in phases],
        }

    @staticmethod
    def _export_item_type(item_type: ItemType, is_required: bool) -> dict[str, Any]:
        """Return an item type by name with its upload layout."""
        return {
            'name': item_type.name,
            'submission_method': item_type.submission_method.value,
            'is_required': is_required,
            'upload_config': None if item_type.name in BUILT_IN_LAYOUT_ITEM_TYPES else item_type.upload_config,
        }
