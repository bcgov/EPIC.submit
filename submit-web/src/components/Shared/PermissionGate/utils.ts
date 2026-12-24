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
 * Whether the user's role on a work allows a Keycloak work role. Team Lead only roles
 * need the role on the work to be TEAM_LEAD; a Team Member or a role that is not synced
 * yet is refused. Mirrors work_role_allows in the API.
 */
export const workRoleAllows = (
  role: string,
  workRole?: StaffWorkRole | null,
) =>
  !TEAM_LEAD_ONLY_WORK_ROLES.includes(role) ||
  workRole === STAFF_WORK_ROLE.TEAM_LEAD;

interface WorkPermissionOptions {
  permissions: string[];
  scopes: string[];
  /** The user's role on the package's work, or null when not synced / no assignment. */
  workRole?: StaffWorkRole | null;
  /** True when the package belongs to a work. Outside a work only the Keycloak roles apply. */
  isWorkPackage?: boolean;
  /** True when the user has an active assignment on the package's work (staff_user_works). */
  hasAssignment?: boolean;
}

/**
 * Like hasPermission, but on a work package a work role is honoured only with an active
 * assignment on that work, and a Team Lead only scope also needs the TEAM_LEAD role there.
 * full_access is never narrowed. Mirrors has_assigned_work_role in the API.
 */
export const hasWorkPermission = ({
  permissions,
  scopes,
  workRole,
  isWorkPackage = true,
  hasAssignment = false,
}: WorkPermissionOptions) => {
  if (permissions.includes(EPIC_SUBMIT_ROLE.full_access)) {
    return true;
  }
  if (!isWorkPackage) {
    return hasPermission({ permissions, scopes });
  }
  if (!hasAssignment) {
    return false;
  }
  return hasPermission({
    permissions,
    scopes: scopes.filter((scope) => workRoleAllows(scope, workRole)),
  });
};

/**
 * Whether the user may perform GIS tasks on a package. GIS admins (gis_extended_edit) and
 * full_access may act on any package; gis_default only on a work package the user is
 * actively assigned to. Mirrors has_gis_access in the API.
 */
export const hasGisPermission = ({
  permissions,
  isWorkPackage,
  hasAssignment,
}: {
  permissions: string[];
  isWorkPackage: boolean;
  hasAssignment: boolean;
}) =>
  hasPermission({ permissions, scopes: [EPIC_SUBMIT_ROLE.gis_extended_edit] }) ||
  (isWorkPackage &&
    hasAssignment &&
    permissions.includes(EPIC_SUBMIT_ROLE.gis_default));
