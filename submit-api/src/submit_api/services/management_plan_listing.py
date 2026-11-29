"""Build the Management Plans card for the current viewer."""
from collections import defaultdict

from werkzeug.exceptions import BadGateway

from submit_api.auth import jwt
from submit_api.enums.package_type import MANAGEMENT_PLAN_RELATED_TYPES
from submit_api.enums.role import RoleEnum
from submit_api.exceptions import PermissionDeniedError
from submit_api.models.user import UserType
from submit_api.schemas.project import AccountProjectPackageSchema, StaffAccountProjectPackageSchema
from submit_api.services.management_plan_requirements import PlanKey, get_requirements
from submit_api.utils.roles import EpicSubmitRole


def list_management_plans(account_project, user):
    """Group visible packages and approved requirements, scoped to this project."""
    is_staff = user.type == UserType.STAFF
    allowed_originals = _allowed_originals(account_project.id, user)
    schema = StaffAccountProjectPackageSchema() if is_staff else AccountProjectPackageSchema()
    active, completed = [], []
    started = defaultdict(list)
    originals = {package.id: package for package in account_project.packages}
    for package in account_project.latest_packages:
        if package.type.name not in MANAGEMENT_PLAN_RELATED_TYPES:
            continue
        original_id = package.version.original_package_id if package.version else package.id
        if allowed_originals is not None and original_id not in allowed_originals:
            continue
        # Show the latest version, but keep the identity of the package that started the plan.
        key = PlanKey.from_package(originals.get(original_id, package))
        started[key].append(package)
        group = completed if package.completed_on else active
        group.append(schema.dump(package))

    groups = [{"group": "active", "rows": active, "count": len(active)}]
    if allowed_originals is None:
        groups.append(_not_started_group(account_project.project, started))
    groups.append({"group": "review_completed", "rows": completed, "count": len(completed)})
    return groups


def _allowed_originals(account_project_id, user):
    """A specific-submission collaborator sees only assigned package families."""
    if user.type == UserType.STAFF:
        if jwt.contains_role([EpicSubmitRole.FULL_ACCESS.value]):
            return None
        if user.staff_user and jwt.contains_role([EpicSubmitRole.MP_VIEW.value]):
            return None
        raise PermissionDeniedError("Management plan access is required.")

    roles = [role for role in user.account_user.roles if role.account_project_id == account_project_id]
    if not roles:
        raise PermissionDeniedError("Project access is required.")
    if all(role.role.role_name == RoleEnum.SPECIFIC_SUBMISSION_CONTRIBUTOR.value for role in roles):
        return {original for role in roles for original in role.original_package_ids or []}
    return None


def _not_started_group(project, started):
    """A requirement stays visible here until its main condition has a package."""
    try:
        requirements = get_requirements(project)
    except BadGateway as exc:
        # Existing packages can still be opened when Conditions is unavailable.
        return {"group": "not_started", "rows": None, "count": None, "error": exc.description}

    rows, warnings, started_plans = [], [], []
    for key, matches in requirements.items():
        name = matches[0]["plan_name"]
        selection = {"type": key.package_type, "condition_number": key.condition_number, "plan_name": name}
        packages = started.get(key, [])
        if len(matches) > 1:
            warnings.append(f"Condition {key.condition_number}: multiple {key.package_type} requirements named {name}.")
        elif not packages:
            rows.append({**selection, "main_condition": matches[0]})
        elif len(packages) == 1:
            # A creation screen opened before another admin started the plan can now link to its latest version.
            started_plans.append({**selection, "package_id": packages[0].id})

    for key, packages in started.items():
        if key not in requirements or len(packages) > 1:
            ids = ", ".join(str(p.version.original_package_id if p.version else p.id) for p in packages)
            warnings.append(f"Check the requirement match for submission package(s) {ids}.")

    rows.sort(key=lambda row: (row["condition_number"], row["plan_name"].casefold(), row["type"]))
    return {"group": "not_started", "rows": rows, "count": len(rows), "warnings": warnings,
            "started_plans": started_plans}
