export type EpicSubmitRole =
  | "eao_edit"
  | "eao_view"
  | "eao_create"
  | "full_access"
  | "mp_view"
  | "mp_edit"
  | "mp_create"
  | "mp_extended_edit"
  | "w_view"
  | "w_edit"
  | "w_create"
  | "w_extended_edit"
  | "gis_extended_edit"
  | "gis_default";

export const EPIC_SUBMIT_ROLE = Object.freeze<
  Record<EpicSubmitRole, EpicSubmitRole>
>({
  eao_edit: "eao_edit",
  eao_view: "eao_view",
  eao_create: "eao_create",
  full_access: "full_access",
  mp_view: "mp_view",
  mp_edit: "mp_edit",
  mp_create: "mp_create",
  mp_extended_edit: "mp_extended_edit",
  w_view: "w_view",
  w_edit: "w_edit",
  w_create: "w_create",
  w_extended_edit: "w_extended_edit",
  gis_extended_edit: "gis_extended_edit",
  // GIS tasks on works the user is assigned to in EPIC.track
  gis_default: "gis_default",
});

/** Role a staff user holds on a single work, synced from EPIC.track. */
export const STAFF_WORK_ROLE = Object.freeze({
  TEAM_LEAD: "TEAM_LEAD",
  TEAM_MEMBER: "TEAM_MEMBER",
} as const);

export type StaffWorkRole =
  (typeof STAFF_WORK_ROLE)[keyof typeof STAFF_WORK_ROLE];

export enum USER_MANAGEMENT_ROLE {
  ACCOUNT_PRIMARY_ADMIN = "ACCOUNT_PRIMARY_ADMIN",
  PROJECT_ADMIN = "PROJECT_ADMIN",
  SPECIFIC_PROJECT_ADMIN = "SPECIFIC_PROJECT_ADMIN",
  SUBMISSION_ADMIN = "SUBMISSION_ADMIN",
  SPECIFIC_SUBMISSION_CONTRIBUTOR = "SPECIFIC_SUBMISSION_CONTRIBUTOR",
}

export const roleDetails: Record<
  USER_MANAGEMENT_ROLE,
  { label: string; info: string }
> = {
  [USER_MANAGEMENT_ROLE.ACCOUNT_PRIMARY_ADMIN]: {
    label: "Regulated Party Account Administrator",
    info: "Full access to all submissions for all projects (including creating new submissions and submitting to EAO), manage all users, and system settings",
  },
  [USER_MANAGEMENT_ROLE.PROJECT_ADMIN]: {
    label: "Project Administrator",
    info: "Full access to all submissions (including creating new submissions and submitting to EAO), manage users, and system settings.",
  },
  [USER_MANAGEMENT_ROLE.SPECIFIC_PROJECT_ADMIN]: {
    label: "Project Administrator - Specific Project(s)",
    info: "Full access to all submissions for the selected projects (including creating new submissions and submitting to EAO), manage users (excluding Regulated Party Account Administrators)",
  },
  [USER_MANAGEMENT_ROLE.SUBMISSION_ADMIN]: {
    label: "Collaborator - All Submissions in Project(s)",
    info: "Can view, start and edit all submissions, current and future, in the selected project(s). Cannot submit to EAO or manage users.",
  },
  [USER_MANAGEMENT_ROLE.SPECIFIC_SUBMISSION_CONTRIBUTOR]: {
    label: "Collaborator - Specific Submissions",
    info: "Access is limited to specific submissions to view and contribute.",
  },
};

export enum ACCOUNT_USER_PERMISSIONS {
  CREATE_PACKAGE = "CREATE_PACKAGE",
  SUBMIT_PACKAGE = "SUBMIT_PACKAGE",
  INVITE_USERS = "INVITE_USERS",
  VIEW_ALL_DOCUMENTS = "VIEW_ALL_DOCUMENTS",
  TEST = "TEST",
}
