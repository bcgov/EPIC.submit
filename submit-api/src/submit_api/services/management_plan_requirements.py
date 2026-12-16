"""Match approved Conditions requirements to the packages started in one account project."""
from collections import defaultdict
from dataclasses import dataclass

from werkzeug.exceptions import BadGateway

from submit_api.enums.management_plan import ManagementPlanSubmissionPurpose
from submit_api.enums.package_type import PackageTypeEnum
from submit_api.exceptions import BadRequestError, ResourceExistsError
from submit_api.services.condition_api_client import ConditionApiClient


@dataclass(frozen=True)
class PlanKey:
    """Identity within one account project. Conditions does not expose a plan ID."""

    package_type: str
    condition_number: int
    normalized_name: str

    @classmethod
    def from_condition(cls, package_type, condition, fallback_name=None):
        """Read the same key from a Conditions row or a historical package snapshot."""
        if not isinstance(condition, dict):
            return None
        name = condition.get("plan_name") or fallback_name
        number = condition.get("condition_number")
        if not isinstance(name, str) or not name.strip():
            return None
        if not str(number).isdecimal():
            return None
        return cls(package_type, int(number), " ".join(name.split()).casefold())

    @classmethod
    def from_package(cls, original):
        """Read the main condition saved when the original package was created."""
        metadata = original.meta.json if original.meta else {}
        return cls.from_condition(original.type.name, (metadata or {}).get("main_condition"), original.name)


def get_requirements(project):
    """Index the approved MP and IEM rows for this project's certificate."""
    return get_certificate_requirements(project.epic_guid)


def get_certificate_requirements(epic_guid):
    """Index the public certificate without needing a database session."""
    requirements = defaultdict(list)
    for condition in ConditionApiClient.get_project_conditions(epic_guid):
        if not isinstance(condition, dict):
            raise BadGateway("Conditions returned an invalid condition.")
        attributes = condition.get("condition_attributes") or {}
        if not isinstance(attributes, dict):
            raise BadGateway("Conditions returned invalid condition attributes.")
        if attributes.get("requires_iem_terms_of_engagement") == "true":
            package_type = PackageTypeEnum.IEM.value
        elif attributes.get("requires_management_plan") == "true":
            package_type = PackageTypeEnum.MANAGEMENT_PLAN.value
        else:
            continue

        # Conditions may still send the old label during the rollout.
        if attributes.get("submitted_to_eao_for") == "N/A":
            attributes["submitted_to_eao_for"] = ManagementPlanSubmissionPurpose.PROVIDE.value

        key = PlanKey.from_condition(package_type, condition)
        if key is None:
            raise BadGateway("Conditions returned a management plan without a number or name.")
        requirements[key].append(condition)
    return requirements


def prepare_package(project, key, supporting_numbers):
    """Resolve the user's selection against the current certificate before saving its snapshot."""
    requirements = get_requirements(project)
    matches = requirements.get(key, [])
    if not matches:
        raise ResourceExistsError("This plan is no longer available. Refresh the project card.")

    if len(matches) > 1:
        raise ResourceExistsError("Multiple approved requirements have this condition number and plan name.")
    condition = matches[0]

    if key.condition_number in supporting_numbers or len(set(supporting_numbers)) != len(supporting_numbers):
        raise BadRequestError("Select each supporting condition once and omit the main condition.")

    # A condition can have several plans. Supporting references are to the parent condition,
    # so save its common fields once without attaching a different plan's attributes.
    parents = {plan.condition_number: rows[0] for plan, rows in requirements.items()}
    supporting = []
    for number in supporting_numbers:
        if number not in parents:
            raise BadRequestError("The supporting condition is unavailable for this project.")
        row = parents[number]
        supporting.append({field: row.get(field) for field in ("condition_number", "condition_name", "condition_text")})
    return {
        "type": key.package_type,
        "name": condition["plan_name"],
        "metadata": {"main_condition": condition, "supporting_conditions": supporting},
    }
