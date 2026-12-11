"""Match project rows before hydrating the cards requested on this page."""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from flask import current_app
from werkzeug.exceptions import BadGateway

from submit_api.enums.package_type import PackageTypeEnum
from submit_api.services.management_plan_listing import not_started_group, unavailable_group
from submit_api.services.management_plan_requirements import get_certificate_requirements
from submit_api.services.package_service import PackageService
from submit_api.utils.cache import cache


@dataclass
class ProjectSearchInfo:
    """Optional metadata for clients that display incomplete searches or request another page."""

    incomplete: bool = False
    matching_ids: list[int] = field(default_factory=list)
    page_ids: list[int] | None = None


@dataclass
class ProjectMatch:
    """Rows needed to build one confirmed project card."""

    package_ids: set[int]
    show_plans: bool
    pending: dict | None
    show_other_reports: bool = False


def search_certificates(guids):
    """Read public certificates once per GUID. Worker threads never access the database."""
    app = current_app._get_current_object()  # pylint: disable=protected-access

    def load(guid):
        with app.app_context():
            key = f"plan-search:{guid}"
            requirements = cache.get(key)
            if requirements is None:
                try:
                    requirements = get_certificate_requirements(guid)
                except BadGateway as exc:
                    return exc
                cache.set(key, requirements, timeout=60)
            return requirements

    guids = set(guids)
    with ThreadPoolExecutor(max_workers=4) as pool:
        return dict(zip(guids, pool.map(load, guids)))


def package_access_row(pkg):
    """Only the fields needed by the shared package permission filter."""
    work = pkg.account_project_work
    return {
        "id": pkg.id, "type": {"name": pkg.type.name},
        "account_project_work_id": pkg.account_project_work_id,
        "account_project_work": {"work_id": work.work_id} if work else None,
        "version": {"original_package_id": pkg.version.original_package_id} if pkg.version else None,
    }


def package_matches(pkg, text, statuses, dated_ids, user_type):
    """Match the submission name as displayed, then evaluate any selected status."""
    if dated_ids is not None and pkg.id not in dated_ids:
        return False
    name = pkg.name
    if text and pkg.type.name == PackageTypeEnum.IEM.value and pkg.meta:
        condition = (pkg.meta.json or {}).get("main_condition") or {}
        if number := condition.get("condition_number"):
            name = f"{number} - {name}"
    if text not in name.casefold():
        return False
    if not statuses:
        return True
    if statuses == {"NOT_STARTED"}:
        return False
    return bool(statuses.intersection(PackageService.calculate_package_statuses(pkg, user_type)))


def matching_requirements(project, certificate, text):
    """Return only matching pending rows. Preserve an outage for an independently matched card."""
    if isinstance(certificate, BadGateway):
        return unavailable_group(certificate.description)
    # If no certificate entry matches, there is no need to match package families.
    if text and not any(text in rows[0]["plan_name"].casefold() for rows in certificate.values()):
        return {"group": "not_started", "rows": [], "count": 0}
    group = not_started_group(project, certificate)
    rows = [row for row in group["rows"] if text in row["plan_name"].casefold()]
    group.update(rows=rows, count=len(rows))
    group.pop("started_plans")
    return group
