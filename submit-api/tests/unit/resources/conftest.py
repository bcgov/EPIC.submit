"""External certificate data for package workflow tests."""
import pytest

from submit_api.services.condition_api_client import ConditionApiClient
from tests.utilities.factory_scenarios import TestPackageScenarios


@pytest.fixture
def approved_package_scenarios(monkeypatch):
    """Publish the MP and IEM used by the existing submission scenarios."""
    plan = TestPackageScenarios.get_payload()["metadata"]["main_condition"]
    terms = {**plan, "condition_attributes": {**plan["condition_attributes"],
                                              "requires_iem_terms_of_engagement": "true"}}
    monkeypatch.setattr(ConditionApiClient, "get_project_conditions", lambda guid: [plan, terms])
