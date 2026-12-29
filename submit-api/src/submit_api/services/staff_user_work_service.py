"""Service for staff user work management."""
from flask import current_app

from submit_api.exceptions import BadRequestError, ResourceNotFoundError
from submit_api.models import StaffUserWork, TrackWork, StaffUser
from submit_api.services.auth_service import AuthService
from submit_api.services.staff_user_service import StaffUserService, _parse_group_path
from submit_api.utils.constants import STAFF_WORK_ROLE_KEYCLOAK_GROUPS, TRACK_KEYCLOAK_GROUP


class StaffUserWorkService:
    """Staff user work management service."""

    @classmethod
    def create_or_update_staff_user_work(cls, email: str, work_id: int, role: str):
        """Create or update staff user work assignment from EPIC.track.

        Args:
            email: Email address of the staff user
            work_id: Work ID from EPIC.track
            role: Work role (TEAM_LEAD or TEAM_MEMBER)

        Returns:
            StaffUserWork: The created or updated work assignment, or None when the
            user has no EPIC.track groups (removed from Track) and is skipped

        Raises:
            ResourceNotFoundError: If user not found or work doesn't exist
            BadRequestError: If invalid input
        """
        try:
            staff_user, username = StaffUserService.get_or_create_staff_user_from_email(email)
        except ValueError as e:
            raise BadRequestError(str(e)) from e
        except ResourceNotFoundError:
            raise
        except Exception as e:  # noqa: B902
            current_app.logger.error(
                f"Failed to fetch user from epic.auth: {str(e)}"
            )
            raise ResourceNotFoundError(
                f"User with email '{email}' not found."
            ) from e

        # Assign group based on role (subgroup under SUBMIT)
        # TEAM_LEAD -> SUBMIT/OPS_TEAM_LEAD, TEAM_MEMBER -> SUBMIT/OPS_TEAM_MEMBER
        keycloak_group = STAFF_WORK_ROLE_KEYCLOAK_GROUPS.get(role)
        if not keycloak_group:
            raise BadRequestError(
                f"Invalid role '{role}'. Must be TEAM_LEAD or TEAM_MEMBER."
            )

        try:
            user_groups = AuthService.get_user_groups(username)
            current_app.logger.info(
                f"Group check for user {username} (email={email}, work_id={work_id}, "
                f"role={role}): expected={keycloak_group!r}, "
                f"paths={[group.get('path') for group in user_groups]}"
            )
            if not cls._has_track_group(user_groups):
                current_app.logger.info(
                    f"Skipping user {username}: no /{TRACK_KEYCLOAK_GROUP}/<name> group, "
                    "user is no longer part of EPIC.track"
                )
                if cls._has_ops_group(user_groups):
                    current_app.logger.info(
                        f"User {username} still has OPS groups, removing stale access"
                    )
                    cls.remove_staff_user_works_by_auth_guid(username)
                return None
            has_role_group = any(
                group.get('path') == keycloak_group
                for group in user_groups
            )
            current_app.logger.info(
                f"Role group match for user {username}: has_role_group={has_role_group}"
            )
            if not has_role_group:
                group_name, sub_group_name = _parse_group_path(keycloak_group)
                AuthService.update_user_group(
                    username, group_name, sub_group_name
                )
                current_app.logger.info(
                    f"Assigned {keycloak_group} group to user {username}"
                )
            else:
                current_app.logger.info(
                    f"User {username} already has {keycloak_group} group"
                )
        except ResourceNotFoundError:
            raise
        except Exception as e:  # noqa: B902  # pylint: disable=broad-exception-caught
            current_app.logger.error(
                f"Failed to assign {keycloak_group} group to user "
                f"{username}: {str(e)}"
            )
            raise ResourceNotFoundError(
                f"Failed to assign required group '{keycloak_group}' to user. "
                "Please ensure the auth service is accessible and try again."
            ) from e

        # Validate work_id exists in track_works
        work = TrackWork.find_by_id(work_id)
        if not work:
            raise ResourceNotFoundError(f"Work with ID {work_id} not found.")

        # Get or create StaffUserWork record and set is_active=True
        staff_user_work = StaffUserWork.get_or_create(
            staff_user_id=staff_user.id,
            work_id=work_id,
            role=role
        )

        current_app.logger.info(
            f"Created/updated work assignment: staff_user_id={staff_user.id}, "
            f"work_id={work_id}, role={role}"
        )

        return staff_user_work

    @staticmethod
    def _has_track_group(user_groups: list) -> bool:
        """Return True if any group is a named sub-group of TRACK (e.g. /TRACK/EAO).

        A bare /TRACK group can remain in Keycloak after a user is removed from
        every Track team, so it does not count as a Track assignment.
        """
        for group in user_groups:
            parts = (group.get('path') or '').strip('/').split('/')
            if len(parts) > 1 and parts[0] == TRACK_KEYCLOAK_GROUP and parts[1]:
                return True
        return False

    @staticmethod
    def _has_ops_group(user_groups: list) -> bool:
        """Return True if the user belongs to any OPS staff work role group."""
        ops_paths = set(STAFF_WORK_ROLE_KEYCLOAK_GROUPS.values())
        return any((group.get('path') or '').strip('/') in ops_paths for group in user_groups)

    @classmethod
    def remove_staff_user_work(cls, work_id: int, email: str):
        """Remove a single staff user's work assignment for a given work ID.

        Deactivates the assignment that matches both ``work_id`` and the staff
        user identified by ``email``. The user's OPS Keycloak groups are only
        removed when they have no remaining active work assignments, so a user
        who still belongs to other works keeps their EPIC.submit access.

        Args:
            work_id: Work ID from EPIC.track
            email: Email address of the staff user to remove from the work

        Raises:
            ResourceNotFoundError: If the staff user or the active assignment
                for the given work ID is not found
        """
        staff_user = StaffUser.get_by_email(email)
        if not staff_user:
            raise ResourceNotFoundError(
                f"Staff user with email '{email}' not found."
            )

        assignment = StaffUserWork.find_by_staff_user_and_work(
            staff_user.id, work_id
        )
        if not assignment or not assignment.is_active:
            raise ResourceNotFoundError(
                f"No active work assignment found for email '{email}' "
                f"and work ID {work_id}."
            )

        assignment.is_active = False
        assignment.persist()

        current_app.logger.info(
            f"Removed work assignment: "
            f"staff_user_id={assignment.staff_user_id}, "
            f"work_id={work_id}, email={email}"
        )

        # Only strip OPS groups when the user has no other active works,
        # otherwise we would revoke access they still need for other works.
        remaining = StaffUserWork.find_by_staff_user_id(staff_user.id)
        if not remaining:
            username = staff_user.user.auth_guid
            cls._remove_ops_groups(username)

    @classmethod
    def remove_staff_user_works_by_auth_guid(cls, auth_guid: str):
        """Remove all staff user work assignments for a user by their auth_guid.

        Deactivates all work assignments and removes OPS_TEAM_MEMBER/OPS_TEAM_LEAD
        groups from the user.

        Args:
            auth_guid: The user's authentication GUID

        Raises:
            ResourceNotFoundError: If staff user not found for the given auth_guid
        """
        staff_user = StaffUser.get_by_guid(auth_guid)
        if not staff_user:
            raise ResourceNotFoundError(
                f"Staff user not found for auth_guid '{auth_guid}'."
            )

        cls._remove_ops_groups(auth_guid)

        # Deactivate all active work assignments
        active_assignments = StaffUserWork.find_by_staff_user_id(staff_user.id)
        for assignment in active_assignments:
            assignment.is_active = False
            assignment.persist()

        current_app.logger.info(
            f"Removed all work assignments for staff_user_id={staff_user.id} "
            f"(auth_guid={auth_guid}), "
            f"{len(active_assignments)} assignment(s) deactivated."
        )

    @classmethod
    def _remove_ops_groups(cls, username: str):
        """Remove OPS groups from a user via epic.auth.

        Args:
            username: The user's auth_guid used as username
        """
        try:
            user_groups = AuthService.get_user_groups(username)
            for _role, group_path in STAFF_WORK_ROLE_KEYCLOAK_GROUPS.items():
                has_group = any(
                    group.get('path') == group_path
                    for group in user_groups
                )
                if has_group:
                    _group_name, sub_group_name = _parse_group_path(group_path)
                    if sub_group_name:
                        AuthService.delete_user_group(
                            username, sub_group_name
                        )
                    else:
                        AuthService.delete_user_group(
                            username, _group_name
                        )
                    current_app.logger.info(
                        f"Removed {group_path} group from user {username}"
                    )
        except Exception as e:  # noqa: B902  # pylint: disable=broad-exception-caught
            current_app.logger.warning(
                f"Failed to remove OPS groups from user "
                f"{username}: {str(e)}"
            )

    @classmethod
    def get_works_for_staff_user(cls, staff_user_id: int):
        """Get all active work assignments for a staff user.

        Args:
            staff_user_id: ID of the staff user

        Returns:
            list[StaffUserWork]: List of active work assignments
        """
        return StaffUserWork.find_by_staff_user_id(staff_user_id)

    @classmethod
    def get_all_staff_work_roles(cls):
        """Get all active staff work role assignments.

        Returns:
            list[StaffUserWork]: List of all active staff work assignments
        """
        return StaffUserWork.query.filter_by(is_active=True).all()
