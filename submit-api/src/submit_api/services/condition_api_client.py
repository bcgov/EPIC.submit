# Copyright © 2024 Province of British Columbia
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
"""Client for the Condition repository API."""
import requests
from flask import current_app
from werkzeug.exceptions import BadGateway

from submit_api.services.keycloak_token_service import KeycloakTokenService


_REQUEST_TIMEOUT = 30


class ConditionApiClient:
    """Client for approved project requirements in Conditions."""

    @staticmethod
    def get_approved_reports_by_project(epic_guid: str) -> list:
        """Return the approved reports for a project identified by its EPIC guid.

        Raises:
            ValueError: if the Condition API base URL is not configured.
            requests.RequestException: if the HTTP call fails.
        """
        base_url = current_app.config.get("CONDITION_API_BASE_URL")
        if not base_url:
            current_app.logger.error("CONDITION_API_BASE_URL is not configured.")
            raise ValueError("CONDITION_API_BASE_URL is not configured.")

        token = KeycloakTokenService.get_service_account_token()
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }
        endpoint = f"{base_url}/api/reports/project/{epic_guid}"

        current_app.logger.info(f"Fetching approved reports from Condition API: {endpoint}")
        response = requests.get(endpoint, headers=headers, timeout=_REQUEST_TIMEOUT)
        response.raise_for_status()
        return (response.json() or {}).get("reports", [])

    @staticmethod
    def get_project_conditions(epic_guid: str) -> list:
        """Read the external, approved conditions that proponents can see."""
        base_url = current_app.config.get("CONDITION_API_BASE_URL")
        if not base_url or not epic_guid:
            raise BadGateway("The project's approved conditions are unavailable.")

        # Internal credentials select a different response shape with draft conditions.
        try:
            response = requests.get(
                f"{base_url}/api/conditions/project/{epic_guid}",
                params={"include_attributes": "true"}, timeout=_REQUEST_TIMEOUT,
            )
            # The public endpoint also uses 404 when a project has no approved conditions.
            if response.status_code == 404 and response.json() == {"message": "Condition not found"}:
                return []
            response.raise_for_status()
            conditions = response.json()["conditions"]
            if not isinstance(conditions, list):
                raise ValueError("Expected a list of conditions.")
            return conditions
        except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
            raise BadGateway("Could not load approved conditions. Try again.") from exc

    @staticmethod
    def get_report_phases():
        """Return active phase names in the order supplied by Conditions."""
        base_url = current_app.config.get("CONDITION_API_BASE_URL")
        try:
            response = requests.get(
                f"{base_url}/api/reports/phases", timeout=_REQUEST_TIMEOUT,
                headers={"Authorization": f"Bearer {KeycloakTokenService.get_service_account_token()}"},
            )
            response.raise_for_status()
            phases = response.json()["phases"]
            if not isinstance(phases, list) or not all(isinstance(phase, str) for phase in phases):
                raise ValueError("Expected report phase names.")
            return phases
        except (requests.RequestException, ValueError, KeyError, TypeError) as exc:
            raise BadGateway("Could not load report phases. Try again.") from exc
