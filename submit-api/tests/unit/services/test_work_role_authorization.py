"""Unit tests for the per-work assignment check layered on top of the Keycloak roles."""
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


def _assignment(role):
    """Return a mock active assignment with the given work role."""
    return Mock(role=role)


class TestWorkRoleAllows:
    """Tests for work_role_allows."""

    def test_team_lead_only_role_allowed_for_team_lead(self):
        """w_extended_edit is allowed for a Team Lead."""
        assert work_role_allows("w_extended_edit", "TEAM_LEAD") is True

    @pytest.mark.parametrize("work_role", ["TEAM_MEMBER", None])
    def test_team_lead_only_role_refused_for_member_or_unsynced(self, work_role):
        """w_extended_edit is refused for a Team Member and when the work role is not synced."""
        assert work_role_allows("w_extended_edit", work_role) is False

    @pytest.mark.parametrize("role_name", ["w_view", "w_edit", "w_create", "gis_default"])
    @pytest.mark.parametrize("work_role", ["TEAM_LEAD", "TEAM_MEMBER", None])
    def test_other_work_roles_allowed_for_every_work_role(self, role_name, work_role):
        """Roles that are not Team Lead only are not narrowed by the work role."""
        assert work_role_allows(role_name, work_role) is True


class TestHasAssignedWorkRole:
    """Tests for authorization.has_assigned_work_role."""

    def test_role_with_active_assignment_is_allowed(self):
        """w_edit with an active assignment on the work is honoured."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit"])), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_MEMBER")):
            assert authorization.has_assigned_work_role("w_edit", 9) is True

    def test_role_without_assignment_is_refused(self):
        """w_edit without an active assignment on the work is not honoured."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit"])), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=None):
            assert authorization.has_assigned_work_role("w_edit", 9) is False

    def test_assignment_without_role_is_refused(self):
        """An assignment alone does not grant a Keycloak role the user does not hold."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_view"])), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_LEAD")):
            assert authorization.has_assigned_work_role("w_edit", 9) is False

    @pytest.mark.parametrize("work_role", ["TEAM_MEMBER", None])
    def test_extended_edit_needs_team_lead_assignment(self, work_role):
        """w_extended_edit is refused unless the assignment's role is TEAM_LEAD."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment(work_role)):
            assert authorization.has_assigned_work_role("w_extended_edit", 9) is False

    def test_no_work_is_refused(self):
        """Without a work there is no assignment to honour."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit"])):
            assert authorization.has_assigned_work_role("w_edit", None) is False


class TestRequireTeamLeadAccessWithWorkRole:
    """Tests for authorization.require_team_lead_access with a package."""

    def test_team_lead_on_the_work_is_allowed(self):
        """A user with w_extended_edit who leads the package's work passes."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=9), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_LEAD")):
            authorization.require_team_lead_access(1)

    @pytest.mark.parametrize("assignment", [_assignment("TEAM_MEMBER"), _assignment(None), None])
    def test_without_team_lead_assignment_is_forbidden(self, assignment):
        """A Team Member, an unsynced role, or no active assignment on the work gets a 403."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=9), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=assignment):
            with pytest.raises(Forbidden):
                authorization.require_team_lead_access(1)

    def test_full_access_skips_the_work_role(self):
        """full_access passes without looking up the work."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["full_access"])), \
                patch.object(authorization, "_get_package_work_id") as lookup:
            authorization.require_team_lead_access(1)
        lookup.assert_not_called()

    def test_non_work_package_uses_keycloak_role_only(self):
        """A package outside a work is checked against the Keycloak role only."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=None), \
                patch.object(authorization, "_find_staff_work_assignment") as lookup:
            authorization.require_team_lead_access(1)
        lookup.assert_not_called()


class TestRequireAcknowledgeAccessWithWorkRole:
    """Tests for authorization.require_acknowledge_access with a package."""

    def test_w_edit_with_assignment_may_acknowledge(self):
        """A Team Member with w_edit and an active assignment on the work may acknowledge."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit", "w_extended_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=9), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_MEMBER")):
            authorization.require_acknowledge_access(True, 1)

    def test_team_lead_with_assignment_may_acknowledge(self):
        """A Team Lead with w_extended_edit and an active TEAM_LEAD assignment may acknowledge."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=9), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_LEAD")):
            authorization.require_acknowledge_access(True, 1)

    def test_member_without_w_edit_is_forbidden(self):
        """w_extended_edit earned on another work does not carry over to a member's work."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=9), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_MEMBER")):
            with pytest.raises(Forbidden):
                authorization.require_acknowledge_access(True, 1)

    def test_without_assignment_is_forbidden(self):
        """w_edit and w_extended_edit are not enough without an active assignment on the work."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit", "w_extended_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=9), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=None):
            with pytest.raises(Forbidden):
                authorization.require_acknowledge_access(True, 1)

    def test_non_work_package_does_not_look_up_a_work(self):
        """Packages outside a work are checked against the Keycloak roles only."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_extended_edit"])), \
                patch.object(authorization, "_get_package_work_id") as lookup:
            authorization.require_acknowledge_access(False, 1)
        lookup.assert_not_called()


class TestHasWorkAcknowledgeRole:
    """Tests for authorization.has_work_acknowledge_role."""

    def test_w_edit_with_assignment_is_allowed(self):
        """w_edit plus an active assignment on the package's work may acknowledge."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=9), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_MEMBER")):
            assert authorization.has_work_acknowledge_role(1) is True

    def test_w_edit_without_assignment_is_refused(self):
        """w_edit without an active assignment on the work may not acknowledge this way."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=9), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=None):
            assert authorization.has_work_acknowledge_role(1) is False

    def test_non_work_package_is_refused(self):
        """w_edit does not acknowledge a package outside a work."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit"])), \
                patch.object(authorization, "_get_package_work_id", return_value=None):
            assert authorization.has_work_acknowledge_role(1) is False


class TestHasGisAccess:
    """Tests for authorization.has_gis_access."""

    @pytest.mark.parametrize("roles", [["gis_extended_edit"], ["full_access"]])
    def test_gis_admin_and_full_access_allowed_on_any_package(self, roles):
        """gis_extended_edit and full_access act on any package without an assignment."""
        with patch.object(authorization, "jwt", _jwt_with_roles(roles)), \
                patch.object(authorization, "_find_staff_work_assignment") as lookup:
            assert authorization.has_gis_access(Mock(account_project_work_id=None)) is True
        lookup.assert_not_called()

    def test_gis_default_with_assignment_is_allowed(self):
        """gis_default is honoured on a work package the user is assigned to."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["gis_default"])), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_MEMBER")):
            assert authorization.has_gis_access(Mock(account_project_work_id=9)) is True

    def test_gis_default_without_assignment_is_refused(self):
        """gis_default is refused on a work the user is not assigned to."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["gis_default"])), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=None):
            assert authorization.has_gis_access(Mock(account_project_work_id=9)) is False

    def test_gis_default_on_non_work_package_is_refused(self):
        """gis_default grants nothing on a package outside a work."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["gis_default"])):
            assert authorization.has_gis_access(Mock(account_project_work_id=None)) is False

    def test_no_gis_role_is_refused(self):
        """An assigned user without a GIS role may not perform GIS tasks."""
        with patch.object(authorization, "jwt", _jwt_with_roles(["w_edit"])), \
                patch.object(authorization, "_find_staff_work_assignment", return_value=_assignment("TEAM_LEAD")):
            assert authorization.has_gis_access(Mock(account_project_work_id=9)) is False

    def test_package_id_lookup(self):
        """has_gis_access_to_package loads the package and applies the same rule."""
        package = Mock(account_project_work_id=9)
        with patch.object(authorization.PackageModel, "find_by_id", return_value=package), \
                patch.object(authorization, "has_gis_access", return_value=True) as check:
            assert authorization.has_gis_access_to_package(1) is True
        check.assert_called_once_with(package)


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

    def test_has_work_assignment(self):
        """has_work_assignment is true only for an active assignment."""
        with patch.object(authorization, "_find_staff_work_assignment", return_value=Mock()):
            assert authorization.has_work_assignment(9) is True
        with patch.object(authorization, "_find_staff_work_assignment", return_value=None):
            assert authorization.has_work_assignment(9) is False

    def test_package_work_id_lookup(self):
        """_get_package_work_id returns the package's work or None."""
        with patch.object(authorization.PackageModel, "find_by_id", return_value=Mock(account_project_work_id=9)):
            assert authorization._get_package_work_id(1) == 9
        with patch.object(authorization.PackageModel, "find_by_id", return_value=None):
            assert authorization._get_package_work_id(1) is None
        assert authorization._get_package_work_id(None) is None

    def test_package_lookup_without_package_returns_none(self):
        """A missing package or id gives no work role."""
        assert authorization._get_staff_work_role_for_package(None) is None
        with patch.object(authorization.PackageModel, "find_by_id", return_value=None):
            assert authorization._get_staff_work_role_for_package(1) is None
