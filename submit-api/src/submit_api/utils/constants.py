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
"""This module contains constants used in the application."""
from datetime import timedelta, timezone


# BC observes Pacific Time (UTC-07:00) year-round.
BC_TIMEZONE = timezone(timedelta(hours=-7), name='PCT')

# Machine-readable error code returned to the client when a user's access has
# been revoked. The frontend keys off this value to eject the user and redirect
# them to the need-access page.
ACCESS_REVOKED_ERROR_CODE = "ACCESS_REVOKED"

SUBMISSION_PACKAGE_TYPE_EMAIL_SENDER_MAP = {
    'Management Plan': 'EAO.ManagementPlanSupport@gov.bc.ca',
    'IEM': 'EAO.ManagementPlanSupport@gov.bc.ca',
}

# Package types accessible via MP_VIEW role
# Add new package types here when they should be accessible to users with mp_view permission
MP_VIEW_PACKAGE_TYPES = [
    'Management Plan',
    'IEM',
]

# Package types a staff user with the mp_view role may SEE in the project
# listing (the "Reports & Recurring Submissions" section is gated the same way
# as the Management Plans section). This is visibility-only: it intentionally
# does NOT grant edit / approve / create operations, and does not change
# package/item status-calculation behaviour. Those semantics stay driven by
# MP_VIEW_PACKAGE_TYPES. Keep this list in sync with MP_VIEW_PACKAGE_TYPES plus
# any read-only types (e.g. 'Report') staff should see but not operate on.
MP_VIEW_VISIBLE_PACKAGE_TYPES = MP_VIEW_PACKAGE_TYPES + ['Report']

# Role-to-operation mappings for MP-type packages
# Note: Roles do NOT stack - each must be granted explicitly
# Users need multiple roles for multiple operations (e.g., mp_view + mp_edit)
MP_ROLE_OPERATIONS = {
    'mp_view': ['read'],
    'mp_edit': ['edit'],  # Does NOT include read
    'mp_create': ['create'],  # Does NOT include read or edit
    'mp_extended_edit': ['approve'],  # Manager-level approval
}

# Role-to-operation mappings for work packages (includes Additional Information)
# Note: Roles do NOT stack - each must be granted explicitly
W_ROLE_OPERATIONS = {
    'w_view': ['read'],
    'w_edit': ['edit'],  # Does NOT include read
    'w_create': ['create'],  # Does NOT include read or edit
    'w_extended_edit': ['approve'],  # Team Lead approval
}

# Keycloak group mappings for staff work role assignments
STAFF_WORK_ROLE_KEYCLOAK_GROUPS = {
    'TEAM_LEAD': 'SUBMIT/OPS_TEAM_LEAD',
    'TEAM_MEMBER': 'SUBMIT/OPS_TEAM_MEMBER'
}

# Keycloak group prefix (path without leading slash) for EPIC.track groups
TRACK_KEYCLOAK_GROUP_PREFIX = 'TRACK/'

# Item type name for GIS/Geospatial submissions
GIS_ITEM_TYPE_NAME = "Geospatial Information"

# S3 folders for report obligation document submissions. Mirror the frontend
# S3_FOLDER values; the primary ("reports") folder holds the required report /
# notification document, the supporting folder holds optional attachments.
REPORTS_FOLDER = "reports"
REPORT_SUPPORTING_DOCUMENTS_FOLDER = "report_supporting_documents"

# Phase for reports that apply in any phase; the condition repo renamed it from
# REPORT_LEGACY_ANY_PHASE on 2026-11-30. Mirrors the frontend ALL_PHASES.
REPORT_ANY_PHASE = "Any Phase as Required"
REPORT_LEGACY_ANY_PHASE = "Phase-Agnostic (submittable at any point)"

# Canonical display order for report obligation phases. Mirrors the frontend
# PHASE_ORDER. Unknown phases are ordered after these, by name.
REPORT_PHASE_ORDER = [
    REPORT_ANY_PHASE,
    "Post-Issuance",
    "Pre-Construction",
    "Construction",
    "Operations",
    "Closure",
    "Post-Closure",
]

MANAGEMENT_PLAN_SUBMISSION_CONFIRMATION_EMAIL_TEMPLATE = 'management_plan_submission_verification.html'
MANAGEMENT_PLAN_UPDATE_REQUEST_CREATED_EMAIL_TEMPLATE = 'update_request_created.html'
NEW_USER_INVITATION_ACCOUNT_ADMIN_EMAIL_TEMPLATE = 'new_user_invitation_account_admin.html'
NEW_USER_INVITATION_PROJECT_ADMIN_EMAIL_TEMPLATE = 'new_user_invitation_project_admin.html'
NEW_USER_INVITATION_COLLABORATOR_EMAIL_TEMPLATE = 'new_user_invitation_collaborator.html'
MANAGEMENT_PLAN_SUBMISSION_NOTIFY_STAFF_EMAIL_TEMPLATE = 'submission_notify_staff.html'
GIS_SUBMISSION_NOTIFY_EMAIL_TEMPLATE = 'submission_notify_gis.html'
SUBMISSION_AWAITING_MANAGER_APPROVAL_EMAIL_TEMPLATE = 'submission_awaiting_manager_approval.html'
MANAGEMENT_PLAN_RESUBMISSION_REQUEST_EMAIL_TEMPLATE = 'management_plan_resubmission_request.html'
SUBMISSION_WITHDRAWN_CONFIRMATION_EMAIL_TEMPLATE = 'submission_withdrawn_confirmation.html'
SUBMISSION_ACKNOWLEDGED_CONFIRMATION_EMAIL_TEMPLATE = 'submission_acknowledgement.html'
