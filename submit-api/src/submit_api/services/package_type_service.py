"""Service for package management."""
from typing import Iterable, List, Dict, Any, Optional, Tuple

from submit_api.enums.package_type import PackageApprovalType
from submit_api.exceptions import ResourceExistsError
from submit_api.models import PackageType, TrackPhase, ItemType, PackageItemType
from submit_api.models.db import db
from submit_api.models.item_type import SubmissionMethod
from submit_api.utils.constants import SUBMISSION_PACKAGE_TYPE_EMAIL_SENDER_MAP
from submit_api.models.project import Project
from submit_api.models.queries.package_type import PackageTypeQueries
from submit_api.services.non_work_package_map_service import NonWorkPackageMapService


class PackageTypeService:
    """Package Type management service."""

    @staticmethod
    def get_email_sender_for_package_type(package_type: str) -> str:
        """Get the email sender for the package type."""
        return SUBMISSION_PACKAGE_TYPE_EMAIL_SENDER_MAP.get(package_type, None)

    @staticmethod
    def ensure_no_phase_overlap(
        name: str, phase_ids: Iterable[Optional[int]], exclude_id: Optional[int] = None
    ) -> None:
        """Refuse a package type that shares a phase with another package type of the same name.

        Same-name package types are told apart by their phases, so their phases must never overlap.
        ``exclude_id`` is the package type being updated, which may share phases with itself.
        """
        overlapping = PackageType.find_overlapping(name, phase_ids, exclude_id)
        if overlapping:
            raise ResourceExistsError(
                f"A '{name}' package type already uses one of these phases. "
                "Package types with the same name cannot share a phase."
            )

    @staticmethod
    def _process_item_types(
        item_types: List[Dict[str, Any]]
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Process item types - validate existing or create new ones.

        Args:
            item_types: List of item type definitions

        Returns:
            Tuple of (processed_item_types_with_metadata, created_item_types)
            where processed_item_types_with_metadata contains dicts with 'id' and 'is_required'

        Raises:
            ValueError: If item type ID not found
        """
        processed_item_types = []
        created_item_types = []

        for item_type_def in item_types:
            is_required = item_type_def.get('is_required', True)
            if 'id' in item_type_def and item_type_def['id'] is not None:
                # Existing item type - validate it exists
                item_type_id = item_type_def['id']
                item_type = ItemType.find_by_id(item_type_id)
                if not item_type:
                    raise ValueError(f"Item type with ID {item_type_id} not found")
                processed_item_types.append({
                    'id': item_type_id,
                    'is_required': is_required
                })
            else:
                # New item type - create it
                item_type_id, created_info = PackageTypeService._create_or_get_item_type(
                    item_type_def['name'],
                    item_type_def['submission_method']
                )
                processed_item_types.append({
                    'id': item_type_id,
                    'is_required': is_required
                })
                if created_info:
                    created_item_types.append(created_info)

        return processed_item_types, created_item_types

    @staticmethod
    def _create_or_get_item_type(
        name: str,
        submission_method: str
    ) -> Tuple[int, Dict[str, Any]]:
        """Create a new item type or get existing one by name.

        Args:
            name: Item type name
            submission_method: Submission method (FORM_SUBMISSION or DOCUMENT_UPLOAD)

        Returns:
            Tuple of (item_type_id, created_info_dict or None)
        """
        # Check if item type with this name already exists
        existing_item_type = ItemType.find_by_name(name)
        if existing_item_type:
            return existing_item_type.id, None

        # Create new item type
        new_item_type = ItemType(
            name=name,
            submission_method=SubmissionMethod[submission_method],
            created_by='system'  # TODO: Get from auth context
        )
        db.session.add(new_item_type)
        db.session.flush()  # Get the ID

        created_info = {
            'id': new_item_type.id,
            'name': new_item_type.name,
            'submission_method': submission_method
        }
        return new_item_type.id, created_info

    @staticmethod
    def _create_item_type_associations(
        package_type_id: int,
        item_types_data: List[Dict[str, Any]]
    ) -> None:
        """Create package-item type associations.

        Args:
            package_type_id: Package type ID
            item_types_data: List of dicts containing 'id' and 'is_required' for each item type
        """
        for idx, item_data in enumerate(item_types_data):
            package_item_type = PackageItemType(
                package_type_id=package_type_id,
                item_type_id=item_data['id'],
                sort_order=idx + 1,
                is_required=item_data.get('is_required', True)
            )
            db.session.add(package_item_type)

    @staticmethod
    def create_or_update_package_type(data: Dict[str, Any]) -> Dict[str, Any]:
        """Create or update a package type with optional phase association.

        This method is idempotent - it will create a new package type if it doesn't exist,
        or update the existing one if it does. It also creates new item types if they don't exist.

        Args:
            data: Dictionary containing:
                - ea_act_name: Environmental Assessment Act name (optional)
                - work_type_name: Work type name (optional)
                - phase_names: Names of the phases (display_name or name) the package type can be submitted in
                  (optional)
                - package_type_name: Name of the package type to create/update
                - package_type_title: Display title for the package type
                - item_types: List of item type definitions (either {'id': int} or
                             {'name': str, 'submission_method': str})

        Returns:
            Dict containing the created/updated package type information

        Raises:
            ValueError: If phase fields provided but phase not found, or item types are invalid
        """
        phases = PackageTypeService._resolve_phases(data)
        phase_ids = {phase.id for phase in phases}

        # Check if package type already exists for exactly these phases (or no phase)
        existing_package_type = PackageType.find_by_name_and_phase_ids(data['package_type_name'], phase_ids)
        # An exact match is an update; sharing only one phase with a same-name package type is refused
        PackageTypeService.ensure_no_phase_overlap(
            data['package_type_name'], phase_ids,
            exclude_id=existing_package_type.id if existing_package_type else None
        )

        # Process item types - create new ones or validate existing ones
        processed_item_types, created_item_types = PackageTypeService._process_item_types(
            data['item_types']
        )

        if existing_package_type:
            # Update existing package type
            package_type = existing_package_type
            package_type.title = data['package_type_title']
            package_type.mandatory = data.get('mandatory', False)
            package_type.versioning_enabled = data.get('versioning_enabled', True)
            package_type.success_message = data.get('success_message')
            package_type.phase_label = data.get('phase_label')
            approval_type = data.get('approval_type')
            if approval_type:
                package_type.approval_type = PackageApprovalType[approval_type]
            else:
                package_type.approval_type = None
            package_type.updated_by = 'system'  # TODO: Get from auth context

            # Remove existing item type associations
            PackageItemType.delete_by_package_type_id(package_type.id)
        else:
            # Create new package type
            approval_type = data.get('approval_type')
            package_type = PackageType(
                name=data['package_type_name'],
                title=data['package_type_title'],
                phase_label=data.get('phase_label'),
                mandatory=data.get('mandatory', False),
                approval_type=PackageApprovalType[approval_type] if approval_type else None,
                versioning_enabled=data.get('versioning_enabled', True),
                success_message=data.get('success_message'),
                created_by='system'  # TODO: Get from auth context
            )
            package_type.set_phases(phases)
            db.session.add(package_type)

        # Flush to get the package_type.id
        db.session.flush()

        # Create item type associations
        PackageTypeService._create_item_type_associations(package_type.id, processed_item_types)

        db.session.commit()

        return {
            'id': package_type.id,
            'name': package_type.name,
            'title': package_type.title,
            'phases': PackageTypeService.describe_phases(package_type),
            'ea_act_name': phases[0].ea_act_name if phases else None,
            'work_type_name': phases[0].work_type_name if phases else None,
            'phase_label': package_type.phase_label,
            'item_type_ids': [item['id'] for item in processed_item_types],
            'created_item_types': created_item_types,
            'created': existing_package_type is None,
            'mandatory': package_type.mandatory,
            'approval_type': package_type.approval_type.value if package_type.approval_type else None,
            'versioning_enabled': package_type.versioning_enabled,
            'success_message': package_type.success_message
        }

    @staticmethod
    def describe_phases(package_type: PackageType) -> List[Dict[str, Any]]:
        """Return the phases a package type is mapped to, in workflow order, with the start and end flags."""
        return [
            {
                'id': mapping.phase_id,
                'name': mapping.phase.display_name or mapping.phase.name,
                'sort_order': mapping.phase.sort_order,
                'enable_submit': mapping.phase.enable_submit,
                'is_start': mapping.is_start,
                'is_end': mapping.is_end,
            }
            for mapping in package_type.ordered_phase_mappings
        ]

    @staticmethod
    def _resolve_phases(data: Dict[str, Any]) -> List[TrackPhase]:
        """Resolve the phases named in the request data, in workflow order.

        Every phase uses the request's EA Act and work type, so all phases belong to one work type. Repeated
        names count once. Returns an empty list when no phase fields are provided (phase-less package type).

        Raises:
            ValueError: If a phase cannot be found.
        """
        phase_names = data.get('phase_names')
        if not (data.get('ea_act_name') and data.get('work_type_name') and phase_names):
            return []

        phases = {}
        for phase_name in phase_names:
            phase = PackageTypeService._find_phase(data, phase_name)
            phases[phase.id] = phase
        return sorted(phases.values(), key=lambda phase: (phase.sort_order or 0, phase.id))

    @staticmethod
    def _find_phase(data: Dict[str, Any], phase_name: str) -> TrackPhase:
        """Find a phase by the request's EA Act and work type and the given phase name."""
        phase = TrackPhase.find_by_identifiers(data['ea_act_name'], data['work_type_name'], phase_name)
        if not phase:
            raise ValueError(
                f"Phase not found for EA Act: '{data['ea_act_name']}', "
                f"Work Type: '{data['work_type_name']}', Phase: '{phase_name}'"
            )
        return phase

    @staticmethod
    def get_by_project_id(project_id: int) -> List[PackageType]:
        """Get package types available for a project: its active work phases plus eligible non-work types."""
        project = Project.find_by_id(project_id)
        eligible_non_work_package_map_ids = [
            package_map.id for package_map in NonWorkPackageMapService.get_eligible_for_project(project)
        ]
        return PackageTypeQueries.find_by_project_id(project_id, eligible_non_work_package_map_ids)
