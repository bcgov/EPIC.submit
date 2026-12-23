"""Unit tests for the per-work role check layered on top of the Keycloak roles."""
from unittest.mock import Mock, patch

import pytest
from werkzeug.exceptions import Forbidden

from submit_api.models.user import UserType
from submit_api.services import authorization
from submit_api.utils.roles import work_role_allows


def _jwt_with_roles(roles):
    """Return a jwt mock whose contains_role matches any of the given roles."""
    mock_jwt = Mock()
    mock_jwt.contains_role.side_effect = lambda required: any(role in roles for role in required)
    return mock_jwt


class TestWorkRoleAllows:
    """Tests for work_role_allows."""

    @pytest.mark.parametrize("work_role", ["TEAM_LEAD", None])
    def test_team_lead_only_role_allowed_for_lead_or_unsynced(self, work_role):
        """w_extended_edit is allowed for a Team Lead and when the work role is not synced."""
        assert work_role_allows("w_extended_edit", work_role) is True

    def test_team_lead_only_role_refused_for_team_member(self):
        """w_extended_edit is refused for a Team Member."""
        assert work_role_allows("w_extended_edit", "TEAM_MEMBER") is False

    @pytest.mark.parametrize("role_name", ["w_view", "w_edit", "w_create"])
    @pytest.mark.parametrize("work_role", ["TEAM_LEAD", "TEAM_MEMBER", None])
    def test_other_work_roles_allowed_for_every_work_role(self, role_name, work_role):
        """Roles that are not Team Lead only are not narrowed by the work role."""
        assert work_role_allows(role_name, work_role) is True


class TestRequireTeamLeadAccessWithWorkRole:
    """Tests for authorization.require_team_lead_access with a package."""

    def test_team_lead_on_the_work_is_allowed(self):
        """A user with w_extended_edit who leads the package's work passes."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_staff_work_role_for_package", return_value="TEAM_LEAD"):
            authorization.require_team_lead_access(1)

    def test_team_member_on_the_work_is_forbidden(self):
        """A user with w_extended_edit who is only a member of the package's work gets a 403."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_staff_work_role_for_package", return_value="TEAM_MEMBER"):
            with pytest.raises(Forbidden):
                authorization.require_team_lead_access(1)

    def test_full_access_skips_the_work_role(self):
        """full_access passes without looking up the work role."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["full_access"])), \
                patch.object(authorization, "_get_staff_work_role_for_package") as lookup:
            authorization.require_team_lead_access(1)
        lookup.assert_not_called()

    def test_unsynced_work_role_falls_back_to_keycloak_roles(self):
        """A null work role leaves the Keycloak role check as the only gate."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_staff_work_role_for_package", return_value=None):
            authorization.require_team_lead_access(1)


class TestRequireAcknowledgeAccessWithWorkRole:
    """Tests for authorization.require_acknowledge_access with a package."""

    def test_member_on_the_work_with_w_edit_may_acknowledge(self):
        """A Team Member on the work still acknowledges through w_edit."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit", "w_extended_edit"])), \
                patch.object(authorization, "_get_staff_work_role_for_package", return_value="TEAM_MEMBER"), \
                patch.object(authorization, "_has_work_assignment_for_package", return_value=True):
            authorization.require_acknowledge_access(True, 1)

    def test_member_on_the_work_without_w_edit_is_forbidden(self):
        """w_extended_edit earned on another work does not carry over to a member's work."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_staff_work_role_for_package", return_value="TEAM_MEMBER"):
            with pytest.raises(Forbidden):
                authorization.require_acknowledge_access(True, 1)

    def test_w_edit_with_assignment_on_the_work_may_acknowledge(self):
        """A user with w_edit who is assigned to the package's work may acknowledge."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_view", "w_edit"])), \
                patch.object(authorization, "_has_work_assignment_for_package", return_value=True):
            authorization.require_acknowledge_access(True, 1)

    def test_w_edit_without_assignment_on_the_work_is_forbidden(self):
        """w_edit alone is not enough when the user is not assigned to the package's work."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_view", "w_edit"])), \
                patch.object(authorization, "_has_work_assignment_for_package", return_value=False):
            with pytest.raises(Forbidden):
                authorization.require_acknowledge_access(True, 1)

    def test_non_work_package_does_not_look_up_a_work_role(self):
        """Packages outside a work are checked against the Keycloak roles only."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_staff_work_role_for_package") as lookup:
            authorization.require_acknowledge_access(False, 1)
        lookup.assert_not_called()


class TestStaffWorkRoleLookup:
    """Tests for the work role lookup helpers."""

    def test_no_work_returns_none(self):
        """A package outside a work has no work role."""
        assert authorization.get_staff_work_role(None) is None

    def test_proponent_returns_none(self):
        """Proponent users have no staff work role."""
        user = Mock(type=UserType.PROPONENT, staff_user=None)
        with patch.object(authorization.UserModel, "get_by_guid", return_value=user), \
                patch.object(authorization.TokenInfo, "get_username", return_value="guid"):
            assert authorization.get_staff_work_role(5) is None

    def test_missing_user_returns_none(self):
        """An unknown user has no staff work role."""
        with patch.object(authorization.UserModel, "get_by_guid", return_value=None), \
                patch.object(authorization.TokenInfo, "get_username", return_value="guid"):
            assert authorization.get_staff_work_role(5) is None

    def test_package_lookup_uses_the_packages_work(self):
        """The package helper passes the package's account project work to the lookup."""
        package = Mock(account_project_work_id=9)
        with patch.object(authorization.PackageModel, "find_by_id", return_value=package), \
                patch.object(authorization, "get_staff_work_role", return_value="TEAM_LEAD") as lookup:
            assert authorization._get_staff_work_role_for_package(1) == "TEAM_LEAD"
        lookup.assert_called_once_with(9)

    def test_assignment_lookup_for_package(self):
        """The assignment helper is true only when the package's work has an active assignment."""
        package = Mock(account_project_work_id=9)
        with patch.object(authorization.PackageModel, "find_by_id", return_value=package):
            with patch.object(authorization, "_find_staff_work_assignment", return_value=Mock()):
                assert authorization._has_work_assignment_for_package(1) is True
            with patch.object(authorization, "_find_staff_work_assignment", return_value=None):
                assert authorization._has_work_assignment_for_package(1) is False
        assert authorization._has_work_assignment_for_package(None) is False

    def test_package_lookup_without_package_returns_none(self):
        """A missing package or id gives no work role."""
        assert authorization._get_staff_work_role_for_package(None) is None
        with patch.object(authorization.PackageModel, "find_by_id", return_value=None):
            assert authorization._get_staff_work_role_for_package(1) is None
