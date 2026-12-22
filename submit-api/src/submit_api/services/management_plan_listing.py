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
from submit_api.utils.condition_number import condition_number_sort_key
from submit_api.utils.roles import EpicSubmitRole


def list_management_plans(account_project, user):
    """Group visible packages and approved requirements, scoped to this project."""
    allowed = allowed_originals(account_project.id, user)
    schema = StaffAccountProjectPackageSchema() if user.type == UserType.STAFF else AccountProjectPackageSchema()
    packages = []
    for package in account_project.latest_packages:
        original_id = package.version.original_package_id if package.version else package.id
        if package.type.name in MANAGEMENT_PLAN_RELATED_TYPES and (allowed is None or original_id in allowed):
            packages.append(schema.dump(package))

    pending = None
    if allowed is None:
        try:
            pending = not_started_group(account_project, get_requirements(account_project.project))
        except BadGateway as exc:
            pending = unavailable_group(exc.description)
    return management_plan_groups(packages, pending)


def management_plan_groups(packages, pending):
    """Use the same group order and counts on filtered and unfiltered cards."""
    plans = [pkg for pkg in packages if pkg["type"]["name"] in MANAGEMENT_PLAN_RELATED_TYPES]
    active = [pkg for pkg in plans if not pkg.get("completed_on")]
    completed = [pkg for pkg in plans if pkg.get("completed_on")]
    groups = [{"group": "active", "rows": active, "count": len(active)}]
    if pending is not None:
        groups.append(pending)
    groups.append({"group": "review_completed", "rows": completed, "count": len(completed)})
    return groups


def unavailable_group(message):
    """Keep certificate outages distinct from an empty group."""
    return {"group": "not_started", "rows": None, "count": None, "error": message}


def allowed_originals(account_project_id, user):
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


def not_started_group(account_project, requirements):
    """Match every started plan, including packages hidden by the current search."""
    originals = {pkg.id: pkg for pkg in account_project.packages}
    started = defaultdict(list)
    for pkg in account_project.latest_packages:
        if pkg.type.name in MANAGEMENT_PLAN_RELATED_TYPES:
            original = originals.get(pkg.version.original_package_id, pkg) if pkg.version else pkg
            started[PlanKey.from_package(original)].append(pkg)

    rows, warnings, started_plans = [], [], []
    for key, matches in requirements.items():
        name = matches[0]["plan_name"]
        selection = {
            "type": key.package_type, "condition_number": str(matches[0]["condition_number"]), "plan_name": name}
        packages = started.get(key, [])
        if len(matches) > 1:
            warnings.append(
                f"Condition {selection['condition_number']}: multiple {key.package_type} requirements named {name}.")
        elif not packages:
            rows.append({**selection, "main_condition": matches[0]})
        elif len(packages) == 1:
            # A creation screen opened before another admin started the plan can now link to its latest version.
            started_plans.append({**selection, "package_id": packages[0].id})

    for key, packages in started.items():
        if key not in requirements or len(packages) > 1:
            ids = ", ".join(str(p.version.original_package_id if p.version else p.id) for p in packages)
            warnings.append(f"Check the requirement match for submission package(s) {ids}.")

    rows.sort(key=lambda row: (
        condition_number_sort_key(row["condition_number"]), row["plan_name"].casefold(), row["type"]))
    return {"group": "not_started", "rows": rows, "count": len(rows), "warnings": warnings,
            "started_plans": started_plans}
