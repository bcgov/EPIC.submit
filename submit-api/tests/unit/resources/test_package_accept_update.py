"""Accept Update passes the staff member's verification choice to the service (SUBMIT-881)."""
from http import HTTPStatus
from unittest.mock import patch

import pytest

from tests.utilities.factory_scenarios import TestJwtClaims
from tests.utilities.factory_utils import factory_auth_header

ENDPOINT = "/api/packages/1/update-request/5"


@pytest.fixture(name="accept_service")
def accept_service_fixture():
    """Stub package access and the service so only the endpoint's wiring is exercised."""
    with patch("submit_api.resources.package.authorization.has_access_to_package"), \
            patch("submit_api.resources.package.PackageService.accept_update_request") as service, \
            patch("submit_api.resources.package.StaffPackageSchema") as schema:
        schema.return_value.dump.return_value = {}
        yield service


@pytest.mark.parametrize("body, expected", [
    ({"verify_documents": True}, True),
    ({"verify_documents": False}, False),
    ({}, False),
])
def test_accept_passes_verify_documents(client, session, jwt, accept_service, body, expected):
    # pylint: disable=unused-argument
    """The checkbox value reaches the service; an empty body accepts without verifying."""
    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)

    response = client.patch(ENDPOINT, json=body, headers=headers)

    assert response.status_code == HTTPStatus.OK
    accept_service.assert_called_once_with(1, 5, verify_documents=expected)


def test_accept_without_a_json_body(client, session, jwt, accept_service):
    # pylint: disable=unused-argument
    """A client that sends no body (no JSON content type) accepts without verifying."""
    headers = factory_auth_header(jwt=jwt, claims=TestJwtClaims.staff_admin_role)

    response = client.patch(ENDPOINT, headers=headers)

    assert response.status_code == HTTPStatus.OK
    accept_service.assert_called_once_with(1, 5, verify_documents=False)
