"""
Authorization Service

Provides utility functions for checking user authorization in the system.
Handles validation of user roles and permissions.
"""
from http import HTTPStatus

from flask_restx import abort

from submit_api.auth import jwt
from submit_api.enums.role import RoleEnum
from submit_api.models import AccountProjectWork, StaffUserWork
from submit_api.models import AccountUser as AccountUserModel
from submit_api.models import Package as PackageModel
from submit_api.models import User as UserModel
from submit_api.models import UserRole as UserRoleModel
from submit_api.models.user import UserType
from submit_api.utils.token_info import TokenInfo
from submit_api.utils.roles import EpicSubmitRole, work_role_allows


def check_has_permissions_on_project(permissions=None, account_project_ids=None):
    """Check if user is assigned to all of the given projects."""
    user: UserModel = UserModel.get_by_guid(TokenInfo.get_username())
    if user.type == UserType.STAFF:
        # Check for full_access role - they have full access
        if jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value]):
            return  # Full access, bypass all checks
        return

    if not user or not user.account_user or not user.account_user.roles or not account_project_ids:
        abort(HTTPStatus.UNAUTHORIZED)

    account_user: AccountUserModel = user.account_user
    user_roles: list[UserRoleModel] = account_user.roles

    # Collect roles that match any of the requested project IDs
    matched_roles = [role for role in user_roles if role.account_project_id in account_project_ids]
    matched_project_ids = {role.account_project_id for role in matched_roles}

    # Require access to ALL requested project IDs
    if not matched_project_ids.issuperset(set(account_project_ids)):
        abort(HTTPStatus.FORBIDDEN)

    if not permissions:
        # If no permissions are required, return success
        return

    # All matched roles must satisfy the required permissions
    required_permissions = set(permissions)
    for role in matched_roles:
        if not set(role.permissions) & required_permissions:
            abort(HTTPStatus.FORBIDDEN)

    return


def has_access_to_package(package_id):  # pylint: disable=too-many-branches
    """Check if user is assigned to the package.

    This function now delegates to PackageAccessControl for staff users
    to provide centralized, operation-aware access control.
    """
    # pylint: disable=import-outside-toplevel
    from submit_api.enums.package_operation import PackageOperation
    # pylint: disable=import-outside-toplevel
    from submit_api.services.package_access_control import PackageAccessControl

    if not package_id:
        abort(HTTPStatus.BAD_REQUEST)

    package = PackageModel.find_by_id(package_id)
    if not package or package.is_deleted:
        abort(HTTPStatus.NOT_FOUND)

    user: UserModel = UserModel.get_by_guid(TokenInfo.get_username())

    # For staff users, use the new centralized access control
    if user.type == UserType.STAFF:
        # Delegate to centralized access control for READ operation
        PackageAccessControl.check_package_access(package_id, PackageOperation.READ)
        return

    # For proponent users, keep existing logic
    if not user or not user.account_user or not user.account_user.roles:
        abort(HTTPStatus.UNAUTHORIZED)

    account_user: AccountUserModel = user.account_user
    user_roles: list[UserRoleModel] = account_user.roles

    sufficient_roles = {
        RoleEnum.ACCOUNT_PRIMARY_ADMIN.value,
        RoleEnum.PROJECT_ADMIN.value,
        RoleEnum.SUBMISSION_ADMIN.value,
    }

    for user_role in user_roles:
        if user_role.role.role_name in sufficient_roles:
            # check for specific access ...
            # check do they belong to the same project
            account_project_id_of_package = PackageModel.get_account_project_id_by_package_id(package_id)
            if account_project_id_of_package == user_role.account_project_id:
                return

        if user_role.role.role_name == RoleEnum.SPECIFIC_SUBMISSION_CONTRIBUTOR.value:
            original_package_id = package.version.original_package_id if package.version else package.id
            if original_package_id in user_role.original_package_ids:
                return

    abort(HTTPStatus.FORBIDDEN)


def _find_staff_work_assignment(account_project_work_id):
    """Return the current staff user's active assignment on the work behind an account project work, or None."""
    if not account_project_work_id:
        return None
    user: UserModel = UserModel.get_by_guid(TokenInfo.get_username())
    if not user or user.type != UserType.STAFF or not user.staff_user:
        return None
    return (
        StaffUserWork.query
        .join(AccountProjectWork, AccountProjectWork.work_id == StaffUserWork.work_id)
        .filter(
            AccountProjectWork.id == account_project_work_id,
            StaffUserWork.staff_user_id == user.staff_user.id,
            StaffUserWork.is_active.is_(True),
        )
        .first()
    )


def get_staff_work_role(account_project_work_id):
    """Return the current staff user's role on the work behind an account project work, or None.

    None means the user is not staff, has no active assignment, or the role is not synced yet.
    """
    assignment = _find_staff_work_assignment(account_project_work_id)
    return assignment.role if assignment else None


def _get_staff_work_role_for_package(package_id):
    """Return the current staff user's work role for a package, or None."""
    package = PackageModel.find_by_id(package_id) if package_id else None
    return get_staff_work_role(package.account_project_work_id) if package else None


def _has_work_assignment_for_package(package_id):
    """Return True if the current staff user has an active assignment on the package's work."""
    package = PackageModel.find_by_id(package_id) if package_id else None
    return bool(package and _find_staff_work_assignment(package.account_project_work_id))


def _get_package_work_id(package_id):
    """Return the account project work id of a package, or None when it has no work or does not exist."""
    package = PackageModel.find_by_id(package_id) if package_id else None
    return package.account_project_work_id if package else None


def has_work_assignment(account_project_work_id) -> bool:
    """Return True if the current staff user has an active assignment on the work."""
    return _find_staff_work_assignment(account_project_work_id) is not None


def has_assigned_work_role(role_name: str, account_project_work_id) -> bool:
    """Return True if the user holds a work Keycloak role and may use it on this work.

    The Keycloak roles are global, so a role is only honoured on a work the user is actively
    assigned to in staff_user_works. Team Lead only roles (w_extended_edit) also need the
    assignment's role to be TEAM_LEAD.
    """
    if not account_project_work_id or not jwt.contains_role([role_name]):
        return False
    assignment = _find_staff_work_assignment(account_project_work_id)
    return assignment is not None and work_role_allows(role_name, assignment.role)


def require_team_lead_access(package_id=None):
    """Check if current user may approve or accept a package (Team Lead).

    Allowed for full_access. On a work package, w_extended_edit is honoured only with an active
    TEAM_LEAD assignment on that work. Outside a work, or without a package, only the Keycloak
    role is checked.

    Args:
        package_id: Package being acted on. Without it only the Keycloak roles are checked.

    Raises:
        HTTPStatus.FORBIDDEN: If the user may not approve
    """
    if jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value]):
        return
    work_id = _get_package_work_id(package_id)
    if work_id:
        allowed = has_assigned_work_role(EpicSubmitRole.W_EXTENDED_EDIT.value, work_id)
    else:
        allowed = jwt.contains_role([EpicSubmitRole.W_EXTENDED_EDIT.value])
    if not allowed:
        abort(HTTPStatus.FORBIDDEN)


def has_work_edit_role() -> bool:
    """Return True if the user holds the work package edit role (w_edit, Team Member)."""
    return jwt.contains_role([EpicSubmitRole.W_EDIT.value])


def has_work_acknowledge_role(package_id) -> bool:
    """Return True if w_edit plus an active assignment on the package's work lets the user acknowledge."""
    return has_assigned_work_role(EpicSubmitRole.W_EDIT.value, _get_package_work_id(package_id))


def require_acknowledge_access(is_work_package: bool, package_id=None):
    """Check if current user may acknowledge a package.

    Allowed for full_access. On a work package the user needs w_extended_edit with an active
    TEAM_LEAD assignment, or w_edit with any active assignment on that work. Outside a work only
    w_extended_edit is accepted. Without a package only the Keycloak roles are checked.

    Args:
        is_work_package: True if the package belongs to an account project work.
        package_id: Package being acted on, used to read the user's assignment on its work.

    Raises:
        HTTPStatus.FORBIDDEN: If the user may not acknowledge
    """
    if jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value]):
        return
    work_id = _get_package_work_id(package_id) if is_work_package else None
    if work_id:
        allowed = (has_assigned_work_role(EpicSubmitRole.W_EXTENDED_EDIT.value, work_id)
                   or has_assigned_work_role(EpicSubmitRole.W_EDIT.value, work_id))
    elif is_work_package:
        allowed = jwt.contains_role([EpicSubmitRole.W_EXTENDED_EDIT.value, EpicSubmitRole.W_EDIT.value])
    else:
        allowed = jwt.contains_role([EpicSubmitRole.W_EXTENDED_EDIT.value])
    if not allowed:
        abort(HTTPStatus.FORBIDDEN)


def has_gis_access(package=None) -> bool:
    """Return True if the user may perform GIS tasks on this package.

    full_access and gis_extended_edit (GIS admin) may act on any package. gis_default is honoured
    only on a work package whose work the user is actively assigned to.
    """
    if jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value, EpicSubmitRole.GIS_EXTENDED_EDIT.value]):
        return True
    work_id = package.account_project_work_id if package else None
    return has_assigned_work_role(EpicSubmitRole.GIS_DEFAULT.value, work_id)


def has_gis_access_to_package(package_id) -> bool:
    """Return True if the user may perform GIS tasks on the package with this id."""
    package = PackageModel.find_by_id(package_id) if package_id else None
    return has_gis_access(package)


def has_gis_extended_edit_role(user_roles=None):
    """Check if user has GIS extended edit role.

    Args:
        user_roles: List of user roles to check. If None, checks current user's roles.

    Returns:
        bool: True if user has GIS extended edit role or full access
    """
    if user_roles is None:
        # Check current user's roles via JWT
        return jwt.contains_role([EpicSubmitRole.GIS_EXTENDED_EDIT.value, EpicSubmitRole.FULL_ACCESS.value])

    # Check provided roles list
    return EpicSubmitRole.GIS_EXTENDED_EDIT.value in user_roles or EpicSubmitRole.FULL_ACCESS.value in user_roles


def require_gis_extended_edit_access():
    """Check if current user has GIS extended edit permission.

    Raises:
        HTTPStatus.FORBIDDEN: If user doesn't have GIS extended edit permission
    """
    # Check for full_access or gis_extended_edit role
    if jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value, EpicSubmitRole.GIS_EXTENDED_EDIT.value]):
        return
    abort(HTTPStatus.FORBIDDEN)


def can_view_other_reports(user, project):
    """The project card and the collection endpoint use the same visibility rule."""
    if not user or not project or not project.is_post_decision:
        return False
    if user.type == UserType.STAFF:
        return jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value]) or bool(
            user.staff_user and jwt.contains_role([EpicSubmitRole.MP_VIEW.value])
        )
    roles = {RoleEnum.ACCOUNT_PRIMARY_ADMIN.value, RoleEnum.PROJECT_ADMIN.value, RoleEnum.SUBMISSION_ADMIN.value}
    return bool(user.account_user and any(
        role.account_project_id == project.id and role.role.role_name in roles for role in user.account_user.roles
    ))
