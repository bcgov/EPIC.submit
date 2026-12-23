import {
  ACCOUNT_USER_PERMISSIONS,
  EPIC_SUBMIT_ROLE,
  STAFF_WORK_ROLE,
  StaffWorkRole,
  USER_MANAGEMENT_ROLE,
} from "@/models/Role";
import { Role } from "@/models/AccountUser";

export function canCreateProjectPackage(projectId: number, roles?: Role[]) {
  return roles?.some(role => role.account_project_id === projectId && role.permissions.includes(ACCOUNT_USER_PERMISSIONS.CREATE_PACKAGE)) ?? false;
}

/** Not Started is searchable only on approved projects with project-wide submission access. */
export function canFilterNotStarted(
  projects: { id: number; project: { has_approved_condition?: boolean } }[] = [],
  roles: Pick<Role, "account_project_id" | "role_name">[] = [],
) {
  return projects.some(({ id, project }) =>
    project.has_approved_condition && roles.some(role =>
      role.account_project_id === id &&
      role.role_name !== USER_MANAGEMENT_ROLE.SPECIFIC_SUBMISSION_CONTRIBUTOR),
  );
}

// Management roles that can see the read-only Reports & Recurring Submissions
// section. Collaborator - Specific Submissions is intentionally excluded.
const REPORTS_SECTION_ROLES: USER_MANAGEMENT_ROLE[] = [
  USER_MANAGEMENT_ROLE.ACCOUNT_PRIMARY_ADMIN,
  USER_MANAGEMENT_ROLE.PROJECT_ADMIN,
  USER_MANAGEMENT_ROLE.SUBMISSION_ADMIN,
];

/**
 * Whether the user may view the Reports & Recurring Submissions section.
 * True for Account/Project Administrators and Collaborator - All Submissions;
 * false for Collaborator - Specific Submissions.
 */
export const canViewReportsSection = (
  userManagementRoles?: Role[],
): boolean => {
  if (!userManagementRoles?.length) {
    return false;
  }
  return userManagementRoles.some((role) =>
    REPORTS_SECTION_ROLES.includes(role.role_name),
  );
};

// Roles that may add report/notification documents received outside
// EPIC.submit: MPT Staff (mp_edit) and MPT Manager (mp_extended_edit).
// full_access is always added by hasPermission.
export const EAO_REPORT_UPLOAD_SCOPES: string[] = [
  EPIC_SUBMIT_ROLE.mp_edit,
  EPIC_SUBMIT_ROLE.mp_extended_edit,
];

export const canAddEaoReportDocument = (roles?: string[]) => {
  if (!roles) {
    return false;
  }
  return hasPermission({
    permissions: roles,
    scopes: EAO_REPORT_UPLOAD_SCOPES,
  });
};

export const checkIfManager = (roles?: string[]) => {
  if (!roles) {
    return false;
  }
  return hasPermission({
    permissions: roles || [],
    scopes: [EPIC_SUBMIT_ROLE.mp_extended_edit],
  });
};

export const checkIfStaff = (roles?: string[]) => {
  if (!roles) {
    return false;
  }
  return (
    !checkIfManager(roles) &&
    hasPermission({
      permissions: roles,
      scopes: [EPIC_SUBMIT_ROLE.eao_view],
    })
  );
};

export const checkIfMPT = (roles?: string[]) => {
  if (!roles) {
    return false;
  }
  return hasPermission({
    permissions: roles,
    scopes: [EPIC_SUBMIT_ROLE.mp_view],
  });
};

export const checkIfGISUser = (roles?: string[]) => {
  if (!roles) {
    return false;
  }
  return hasPermission({
    permissions: roles || [],
    scopes: [EPIC_SUBMIT_ROLE.gis_extended_edit],
  });
};

export const hasPermission = ({
  permissions,
  scopes,
}: {
  permissions: string[];
  scopes: string[];
}) => {
  // Always include full_access role in the scopes check
  const scopesWithFullAccess = [...scopes, EPIC_SUBMIT_ROLE.full_access];
  
  const scopesMap = scopesWithFullAccess.reduce(
    (acc, scope) => {
      acc[scope] = true;
      return acc;
    },
    {} as Record<string, boolean>,
  );

  return permissions.some((permission) => scopesMap[permission]);
};

// Work roles only a Team Lead may use on a work. The Keycloak roles are global, so a
// user who leads one work and is a Team Member on another holds w_extended_edit on both;
// the role on the work decides. Mirrors TEAM_LEAD_ONLY_WORK_ROLES in the API.
const TEAM_LEAD_ONLY_WORK_ROLES: string[] = [EPIC_SUBMIT_ROLE.w_extended_edit];

/**
 * False only when the user is a Team Member on the work and the role is Team Lead only.
 * A missing work role (not synced yet, or not a work package) leaves the Keycloak role
 * check as the only gate.
 */
export const workRoleAllows = (
  role: string,
  workRole?: StaffWorkRole | null,
) =>
  !(
    workRole === STAFF_WORK_ROLE.TEAM_MEMBER &&
    TEAM_LEAD_ONLY_WORK_ROLES.includes(role)
  );

/**
 * Like hasPermission, but a Team Lead only scope also needs the user's role on the work
 * to allow it. full_access is never narrowed by the work role.
 */
export const hasWorkPermission = ({
  permissions,
  scopes,
  workRole,
}: {
  permissions: string[];
  scopes: string[];
  workRole?: StaffWorkRole | null;
}) =>
  hasPermission({
    permissions,
    scopes: scopes.filter((scope) => workRoleAllows(scope, workRole)),
  });
