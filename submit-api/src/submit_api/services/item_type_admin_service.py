"""Administration service for item types and their upload configurations."""
from __future__ import annotations

from collections import defaultdict
from typing import Any

from flask import current_app
from sqlalchemy import func

from submit_api.exceptions import ResourceExistsError, ResourceNotFoundError, UnprocessableEntityError
from submit_api.models import Item, ItemType, PackageItemType, PackageType, Submission, SubmittedDocument, db
from submit_api.models.item_type import SubmissionMethod
from submit_api.models.submission import MAIN_DOCUMENT_SORT_ORDER, SubmissionType
from submit_api.utils.constants import GIS_ITEM_TYPE_NAME


# Item types whose upload sections are coded in the application (hand-written proponent and update forms),
# so their layout cannot be configured here. Names match the item_types table.
BUILT_IN_LAYOUT_ITEM_TYPES = frozenset({
    'Management Plan', 'IEM Terms of Engagement', 'Consultation Record(s)',
})

# Folders that trigger platform behaviour (GIS processing), mapped to the only item type allowed to use them.
RESTRICTED_FOLDERS = {
    'geospatial': GIS_ITEM_TYPE_NAME,
}


class ItemTypeAdminService:
    """Lists, creates and updates item types, guarding upload layouts that already hold documents."""

    @classmethod
    def list_item_types(cls) -> list[dict[str, Any]]:
        """Return every item type with the package types that use it and the folders holding documents."""
        return cls.describe(ItemType.query.order_by(ItemType.name, ItemType.id).all())

    @classmethod
    def get_item_type(cls, item_type_id: int) -> dict[str, Any]:
        """Return one item type with its usage."""
        return cls.describe([cls._get_or_404(item_type_id)])[0]

    @classmethod
    def describe(cls, item_types: list[ItemType]) -> list[dict[str, Any]]:
        """Serialize item types together with their package type usage and used folders."""
        usage = cls._package_type_usage()
        used_folders = cls.used_folders_by_item_type()
        item_counts = cls.item_counts_by_item_type()
        return [
            {
                'id': item_type.id,
                'name': item_type.name,
                'submission_method': item_type.submission_method.value,
                'upload_config': item_type.upload_config,
                'built_in_layout': item_type.name in BUILT_IN_LAYOUT_ITEM_TYPES,
                'package_types': usage.get(item_type.id, []),
                'item_count': item_counts.get(item_type.id, 0),
                'used_folders': [
                    {'folder': folder, **info}
                    for folder, info in sorted(used_folders.get(item_type.id, {}).items())
                ],
            }
            for item_type in item_types
        ]

    @classmethod
    def create_item_type(cls, data: dict[str, Any]) -> dict[str, Any]:
        """Create an item type, optionally with an upload configuration."""
        name = (data.get('name') or '').strip()
        if not name:
            raise UnprocessableEntityError('Item type name is required.')
        if ItemType.find_by_name(name):
            raise ResourceExistsError(f"Item type '{name}' already exists.")

        method = SubmissionMethod(data['submission_method'])
        config = data.get('upload_config')
        cls._ensure_config_allowed(method, config)
        cls.ensure_folders_allowed(name, config)

        item_type = ItemType(name=name, submission_method=method, upload_config=config)
        db.session.add(item_type)
        db.session.commit()
        current_app.logger.info(f"Created item type {item_type.id} ({item_type.name})")
        return cls.describe([item_type])[0]

    @classmethod
    def update_item_type(cls, item_type_id: int, data: dict[str, Any]) -> dict[str, Any]:
        """Change the submission method or upload configuration of an item type; the name never changes."""
        item_type = cls._get_or_404(item_type_id)
        if data.get('name') is not None and data['name'].strip() != item_type.name:
            raise UnprocessableEntityError('The item type name cannot be changed.')
        if item_type.name in BUILT_IN_LAYOUT_ITEM_TYPES:
            raise ResourceExistsError(
                f"'{item_type.name}' uses a built-in upload layout that is coded in the application "
                'and cannot be changed here.'
            )

        cls.apply_changes(item_type, data)
        db.session.add(item_type)
        db.session.commit()
        current_app.logger.info(f"Updated item type {item_type.id} ({item_type.submission_method.value})")
        return cls.describe([item_type])[0]

    @classmethod
    def apply_changes(cls, item_type: ItemType, data: dict[str, Any]) -> None:
        """Apply a method and/or layout change in the current session.

        The method can only change while no package contains the item type. Switching to
        FORM_SUBMISSION clears the upload layout. A layout is checked against uploaded documents.
        """
        method = SubmissionMethod(data['submission_method']) if data.get('submission_method') else None
        if method is not None and method != item_type.submission_method:
            cls._change_method(item_type, method)
        if method == SubmissionMethod.FORM_SUBMISSION:
            if data.get('upload_config') is not None:
                raise UnprocessableEntityError('A form submission item type cannot have an upload configuration.')
            item_type.upload_config = None
            return
        if 'upload_config' in data:
            config = data['upload_config']
            cls._ensure_config_allowed(item_type.submission_method, config)
            cls.ensure_folders_allowed(item_type.name, config)
            used_folders = cls.used_folders_by_item_type().get(item_type.id, {})
            cls.validate_config_against_documents(
                config, used_folders, had_config=item_type.upload_config is not None
            )
            item_type.upload_config = config

    @classmethod
    def _change_method(cls, item_type: ItemType, method: SubmissionMethod) -> None:
        """Switch the submission method, only while no package contains the item type yet."""
        count = cls.item_counts_by_item_type([item_type.id]).get(item_type.id, 0)
        if count:
            raise ResourceExistsError(
                f"The submission method of '{item_type.name}' cannot change because "
                f"{count} package(s) already contain this item type."
            )
        item_type.submission_method = method

    @staticmethod
    def item_counts_by_item_type(item_type_ids: list[int] | None = None) -> dict[int, int]:
        """Return, per item type, how many package items use it."""
        query = db.session.query(Item.type_id, func.count(Item.id)).group_by(Item.type_id)
        if item_type_ids is not None:
            query = query.filter(Item.type_id.in_(item_type_ids))
        return dict(query.all())

    @staticmethod
    def validate_config_against_documents(
        config: dict[str, Any] | None, used_folders: dict[str, dict[str, Any]], had_config: bool
    ) -> None:
        """Refuse a layout that would hide or re-prioritise documents that were already uploaded."""
        if not used_folders:
            return
        if config is None:
            if had_config:
                raise ResourceExistsError(
                    'Documents were already uploaded using this layout, so it cannot be removed.'
                )
            return

        sections = {section['folder']: section for section in config['sections']}
        missing = sorted(set(used_folders) - set(sections))
        if missing:
            raise ResourceExistsError(
                f"Documents already exist in folder(s) {', '.join(missing)}; keep a section for each of them."
            )
        changed_role = sorted(
            folder for folder, info in used_folders.items()
            if info['role'] and sections[folder]['role'] != info['role']
        )
        if changed_role:
            raise ResourceExistsError(
                f"The role of folder(s) {', '.join(changed_role)} cannot change because documents were uploaded."
            )

    @classmethod
    def used_folders_by_item_type(cls) -> dict[int, dict[str, dict[str, Any]]]:
        """Return, per item type, the folders holding documents with their count and main/supporting role."""
        rows = (
            db.session.query(
                Item.type_id, SubmittedDocument.folder, Submission.sort_order, func.count(Submission.id)
            )
            .join(Submission, Submission.item_id == Item.id)
            .join(SubmittedDocument, SubmittedDocument.id == Submission.submitted_document_id)
            .filter(
                Submission.type == SubmissionType.DOCUMENT,
                Submission.deleted.is_(False),
                SubmittedDocument.folder.isnot(None),
            )
            .group_by(Item.type_id, SubmittedDocument.folder, Submission.sort_order)
            .all()
        )
        return cls.fold_used_folders(rows)

    @staticmethod
    def fold_used_folders(rows) -> dict[int, dict[str, dict[str, Any]]]:
        """Fold (item type, folder, sort order, count) rows into per item type folder usage."""
        counts: dict[int, dict[str, int]] = defaultdict(lambda: defaultdict(int))
        orders: dict[int, dict[str, set]] = defaultdict(lambda: defaultdict(set))
        for item_type_id, folder, sort_order, count in rows:
            counts[item_type_id][folder] += count
            orders[item_type_id][folder].add(sort_order)

        folded: dict[int, dict[str, dict[str, Any]]] = {}
        for item_type_id, folders in counts.items():
            folded[item_type_id] = {}
            for folder, count in folders.items():
                sort_orders = orders[item_type_id][folder]
                if sort_orders == {MAIN_DOCUMENT_SORT_ORDER}:
                    role = 'main'
                elif MAIN_DOCUMENT_SORT_ORDER not in sort_orders:
                    role = 'supporting'
                else:
                    role = None
                folded[item_type_id][folder] = {'count': count, 'role': role}
        return folded

    @staticmethod
    def ensure_folders_allowed(item_type_name: str, config: dict[str, Any] | None) -> None:
        """Refuse folders that belong to another item type, such as geospatial outside Geospatial Information."""
        if not config:
            return
        folders = {section.get('folder') for section in config.get('sections', [])}
        misplaced = sorted(
            folder for folder, owner in RESTRICTED_FOLDERS.items()
            if folder in folders and owner != item_type_name
        )
        if misplaced:
            raise UnprocessableEntityError(
                f"Folder(s) reserved by the platform: {', '.join(misplaced)}. "
                f"Only the '{RESTRICTED_FOLDERS[misplaced[0]]}' item type can use them."
            )

    @staticmethod
    def _ensure_config_allowed(method: SubmissionMethod, config: dict[str, Any] | None) -> None:
        """Only DOCUMENT_UPLOAD item types may carry an upload configuration."""
        if config is not None and method != SubmissionMethod.DOCUMENT_UPLOAD:
            raise UnprocessableEntityError('An upload configuration is only valid for DOCUMENT_UPLOAD item types.')

    @staticmethod
    def _package_type_usage() -> dict[int, list[dict[str, Any]]]:
        """Return the package types each item type is attached to."""
        rows = (
            db.session.query(PackageItemType.item_type_id, PackageType.id, PackageType.name, PackageType.title)
            .join(PackageType, PackageType.id == PackageItemType.package_type_id)
            .order_by(PackageType.name, PackageType.id)
            .all()
        )
        usage: dict[int, list[dict[str, Any]]] = defaultdict(list)
        for item_type_id, package_type_id, name, title in rows:
            usage[item_type_id].append({'id': package_type_id, 'name': name, 'title': title})
        return usage

    @staticmethod
    def _get_or_404(item_type_id: int) -> ItemType:
        """Return the item type or raise a 404."""
        item_type = ItemType.find_by_id(item_type_id)
        if not item_type:
            raise ResourceNotFoundError(f'Item type with id {item_type_id} not found.')
        return item_type
