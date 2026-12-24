# Copyright © 2024 Province of British Columbia
#
# Licensed under the Apache License, Version 2.0 (the 'License');
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an 'AS IS' BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
"""Role definitions."""
from enum import Enum


class EpicSubmitRole(Enum):
    """User Role."""

    EAO_EDIT = "eao_edit"
    EAO_VIEW = "eao_view"
    EAO_CREATE = "eao_create"
    MANAGE_USERS = "manage-users"
    FULL_ACCESS = "full_access"

    # Management Plan package roles
    MP_VIEW = "mp_view"
    MP_EDIT = "mp_edit"
    MP_CREATE = "mp_create"
    MP_EXTENDED_EDIT = "mp_extended_edit"

    # Work package roles
    W_VIEW = "w_view"
    W_EDIT = "w_edit"
    W_CREATE = "w_create"
    W_EXTENDED_EDIT = "w_extended_edit"

    # GIS role
    GIS_EXTENDED_EDIT = "gis_extended_edit"
    # GIS tasks on works the user is assigned to in staff_user_works
    GIS_DEFAULT = "gis_default"


class StaffWorkRole(Enum):
    """Role a staff user holds on a single work (synced from EPIC.track)."""

    TEAM_LEAD = "TEAM_LEAD"
    TEAM_MEMBER = "TEAM_MEMBER"


# Work roles that only a Team Lead may use on a work. The Keycloak roles are global, so a user who
# is Team Lead on one work and Team Member on another holds both; the role on the work decides.
TEAM_LEAD_ONLY_WORK_ROLES = (EpicSubmitRole.W_EXTENDED_EDIT.value,)


def work_role_allows(role_name: str, work_role: str | None) -> bool:
    """Return True if the user's role on a work allows the given Keycloak work role.

    Team Lead only roles (w_extended_edit) need the role on the work to be TEAM_LEAD; a Team Member
    or a role that is not synced yet is refused. Other roles are not narrowed by the work role.
    Callers must check separately that the user has an active assignment on the work.
    """
    if role_name in TEAM_LEAD_ONLY_WORK_ROLES:
        return work_role == StaffWorkRole.TEAM_LEAD.value
    return True
