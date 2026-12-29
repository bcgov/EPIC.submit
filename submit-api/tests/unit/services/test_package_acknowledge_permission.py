"""Unit tests for the role check on package acknowledgement and approval.

Acknowledge and approve share one rule: only w_extended_edit or full_access users
may perform them. A gis_extended_edit user is only allowed when they also hold one
of those roles.
"""
from contextlib import contextmanager
from unittest.mock import Mock, patch

import pytest
from werkzeug.exceptions import Forbidden

from submit_api.enums.package_type import PackageApprovalType
from submit_api.models.package import PackageStatus
from submit_api.services import authorization
from submit_api.services.package_service import PackageService


@pytest.fixture(autouse=True)
def _mock_current_app():
    """Patch current_app so service logger calls work without an app context."""
    with patch("submit_api.services.package_service.current_app", new=Mock()):
        yield


@contextmanager
def _fake_session_scope():
    """Yield a mock session that behaves like the real session_scope contextmanager."""
    yield Mock()


def _package(approval_type=PackageApprovalType.A, work_id=None):
    """Build a mock package with no items; work_id is set for work packages."""
    package = Mock()
    package.id = 1
    package.account_project_work_id = work_id
    package.type.approval_type = approval_type
    package.items = []
    package.update_requests = []
    package.status = []
    return package


def _jwt_with_roles(roles):
    """Return a jwt mock whose contains_role matches any of the given roles."""
    mock_jwt = Mock()
    mock_jwt.contains_role.side_effect = lambda required: any(role in roles for role in required)
    return mock_jwt


class TestRequireTeamLeadAccess:
    """Tests for authorization.require_team_lead_access."""

    @pytest.mark.parametrize("roles", [
        ["w_extended_edit"],
        ["full_access"],
        ["w_extended_edit", "gis_extended_edit"],
        ["full_access", "gis_extended_edit"],
    ])
    def test_allows_w_extended_edit_or_full_access(self, roles):
        """Users with w_extended_edit or full_access pass, with or without the GIS role."""
        with patch.object(authorization, "jwt", _jwt_with_roles(roles)):
            authorization.require_team_lead_access()

    @pytest.mark.parametrize("roles", [["gis_extended_edit"], ["eao_view"], []])
    def test_forbids_other_roles(self, roles):
        """Users without w_extended_edit or full_access get a 403."""
        with patch.object(authorization, "jwt", _jwt_with_roles(roles)):
            with pytest.raises(Forbidden):
                authorization.require_team_lead_access()


class TestRequireAcknowledgeAccess:
    """Tests for authorization.require_acknowledge_access."""

    @pytest.mark.parametrize("roles", [["w_extended_edit"], ["full_access"]])
    @pytest.mark.parametrize("is_work_package", [True, False])
    def test_team_lead_and_full_access_allowed(self, roles, is_work_package):
        """Team Lead and full_access users may acknowledge any package."""
        with patch.object(authorization, "jwt", _jwt_with_roles(roles)):
            authorization.require_acknowledge_access(is_work_package)

    def test_team_member_allowed_on_work_package(self):
        """A user with w_edit (Team Member) may acknowledge a work package."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_view", "w_edit"])):
            authorization.require_acknowledge_access(True)

    def test_team_member_forbidden_on_non_work_package(self):
        """w_edit alone does not allow acknowledging a package outside a work."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_view", "w_edit"])):
            with pytest.raises(Forbidden):
                authorization.require_acknowledge_access(False)

    @pytest.mark.parametrize("roles", [["w_view"], ["gis_extended_edit"], ["eao_edit"], []])
    def test_forbids_other_roles(self, roles):
        """Users without w_edit, w_extended_edit or full_access get a 403."""
        with patch.object(authorization, "jwt", _jwt_with_roles(roles)):
            with pytest.raises(Forbidden):
                authorization.require_acknowledge_access(True)

    def test_w_edit_cannot_approve(self):
        """w_edit does not satisfy the Team Lead check used for approve and accept."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_view", "w_edit"])):
            with pytest.raises(Forbidden):
                authorization.require_team_lead_access()


class TestAcknowledgePackagePermission:
    """Tests for the role check in PackageService.acknowledge_package."""

    @patch("submit_api.services.package_service.SubmitEmailQueueService")
    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch("submit_api.services.package_service.authorization.require_acknowledge_access")
    @patch.object(PackageService, "get_package_by_id")
    def test_acknowledge_checks_acknowledge_access(self, mock_get, mock_auth, _mock_email):
        """Acknowledging checks access with the package kind, then acknowledges the package."""
        mock_get.return_value = _package(work_id=7)

        result = PackageService.acknowledge_package(1)

        mock_auth.assert_called_once_with(True, 1)
        assert result.status == [PackageStatus.ACKNOWLEDGED.value]

    @patch("submit_api.services.package_service.session_scope", _fake_session_scope)
    @patch(
        "submit_api.services.package_service.authorization.require_acknowledge_access",
        side_effect=Forbidden(),
    )
    @patch.object(PackageService, "get_package_by_id")
    def test_acknowledge_forbidden_without_role(self, mock_get, _mock_auth):
        """A user without the required role is rejected and the package is not changed."""
        package = _package()
        mock_get.return_value = package

        with pytest.raises(Forbidden):
            PackageService.acknowledge_package(1)

        assert package.status == []
