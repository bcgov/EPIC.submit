import { AccountProjectWork } from "./AccountProjectWork";
import { StatusEntry, buildRoleFilters } from "./Status";
import { StaffWorkRole } from "./Role";
import { InternalStaffDocument, SubmissionItem } from "./SubmissionItem";
import { UpdateRequest } from "./UpdateRequest";

export enum SubmissionPackageType {
  MANAGEMENT_PLAN = "Management Plan",
  IEM = "IEM",
  IPD = "IPD",
  REVISED_APPLICATION = "EA Revised Application",
  ADDITIONAL_INFORMATION = "Additional Information",
  REPORT = "Report",
}

// Report-style package types, grouped as reports in the UI.
export const REPORT_RELATED_TYPES: SubmissionPackageType[] = [
  SubmissionPackageType.REPORT,
];

export type ProjectReport = {
  id: number;
  project_id: number;
  report_id: number;
  condition_number?: string | null;
  condition_subsection?: string | null;
  report_type?: string | null;
  report_sub_type?: string | null;
  report_name?: string | null;
  phase?: string | null;
  frequency?: string | null;
  timing?: string | null;
  management_plan?: string | null;
  display_name?: string | null;
  also_required_in_phases?: string[];
};

export const MANAGEMENT_PLAN_RELATED_TYPES: SubmissionPackageType[] =
  [SubmissionPackageType.MANAGEMENT_PLAN, SubmissionPackageType.IEM];

export enum SubmissionPackageApprovalType {
  A = "A",
  B = "B",
  C = "C",
}

/** A phase a package type can be submitted in. */
export type PackageTypePhase = {
  id: number;
  name: string;
  sort_order?: number | null;
  enable_submit: boolean;
  is_start: boolean;
  is_end: boolean;
};

export type PackageType = {
  id: number;
  name: SubmissionPackageType;
  title?: string;
  versioning_enabled: boolean;
  mandatory: boolean;
  approval_type?: SubmissionPackageApprovalType;
  success_message?: string;
  /** Phases the package type can be submitted in, in workflow order. Empty for phase-less types. */
  phases?: PackageTypePhase[];
  phase_label?: string | null;
};

/**
 * Whether a package type is a "named submission": the proponent names it, adds a description and uploads
 * documents, and EAO staff verify them with an optional acknowledgement (Additional Information and the
 * types that work like it). Every approval type A type qualifies, versioned or not and mandatory or not,
 * except the report types, which have their own flow.
 */
export const isNamedSubmissionType = (
  type?: Partial<Pick<PackageType, "name" | "approval_type">> | null,
): boolean =>
  type?.approval_type === SubmissionPackageApprovalType.A &&
  !(type.name && REPORT_RELATED_TYPES.includes(type.name));

/**
 * Whether acknowledging a package of this type locks it. Acknowledgement is the final review action
 * for approval types A and B: open update requests are closed and staff can no longer send one. Type C
 * keeps its requests until approval. Mirrors PackageType.locks_on_acknowledgement.
 */
export const locksOnAcknowledgement = (
  type?: Partial<Pick<PackageType, "approval_type">> | null,
): boolean =>
  type?.approval_type === SubmissionPackageApprovalType.A ||
  type?.approval_type === SubmissionPackageApprovalType.B;

// These statuses are just for UI purposes, the actual canonical business statuses are PackageStatus
export type NonCanonicalPackageStatus =
  | "REVISION_REQUIRED"
  | "UPDATED"
  | "NO_REVISION_REQUIRED"
  | "RESUBMITTED"
  | "UPDATE_REQUESTED"
  | "REVISION_REQUESTED"
  | "REVIEW_COMPLETED";

export const NON_CANONICAL_PACKAGE_STATUS: Record<
  NonCanonicalPackageStatus,
  StatusEntry<NonCanonicalPackageStatus>
> = {
  REVISION_REQUIRED: {
    value: "REVISION_REQUIRED",
    label: "Revision Required",
    filter: ["proponent"],
    sortOrder: 8,
  },
  NO_REVISION_REQUIRED: {
    value: "NO_REVISION_REQUIRED",
    label: "No Revision Required",
  },
  RESUBMITTED: {
    value: "RESUBMITTED",
    label: "Resubmitted",
    filter: ["eao"],
    sortOrder: 2,
  },
  UPDATED: {
    value: "UPDATED",
    label: "Updated",
    filter: ["proponent", "eao"],
    sortOrder: 10,
  },
  UPDATE_REQUESTED: {
    value: "UPDATE_REQUESTED",
    label: "Update Requested",
    filter: ["proponent", "eao"],
    sortOrder: 7,
  },
  REVISION_REQUESTED: {
    value: "REVISION_REQUESTED",
    label: "Revision Requested",
    filter: ["eao"],
    sortOrder: 9,
  },
  REVIEW_COMPLETED: {
    value: "REVIEW_COMPLETED",
    label: "Review Completed",
    filter: ["proponent", "eao"],
    sortOrder: 12,
  },
};

export type PackageStatus =
  | "IN_REVIEW"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "ACCEPTED"
  | "SATISFIED"
  | "REJECTED"
  | "REVIEW_REJECTED"
  | "REVIEW_NOT_COMPLETED"
  | "REVIEWED"
  | "PROVIDED"
  | "COMPLETED"
  | "SUBMITTED"
  | "PARTIALLY_COMPLETED"
  | "NEW_SUBMISSION"
  | "NEW"
  | "IN_PROGRESS"
  | "UNDER_CONSULTATION_CHECK"
  | "PASSED_CONSULTATION_CHECK"
  | "AWAITING_MANAGER_APPROVAL"
  | "FAILED_CONSULTATION_CHECK"
  | "CREATED"
  | "REQUESTED_BY_EAO"
  | "INTERNAL_VERIFICATION"
  | "VERIFIED"
  | "READY_FOR_ACKNOWLEDGEMENT"
  | "READY_FOR_APPROVAL"
  | "ACKNOWLEDGED"
  | "NOT_APPROVED"
  | "NOT_ACCEPTED"
  | "WITHDRAWN"
  | "UPLOADED_BY_EAO";

export const PACKAGE_STATUS: Record<
  PackageStatus,
  StatusEntry<PackageStatus>
> = {
  IN_REVIEW: {
    value: "IN_REVIEW",
    label: "In Review",
  },
  UNDER_REVIEW: {
    value: "UNDER_REVIEW",
    label: "Under Review",
    filter: ["proponent", "eao"],
    sortOrder: 11,
  },
  APPROVED: {
    value: "APPROVED",
    label: "Approved",
  },
  REJECTED: {
    value: "REJECTED",
    label: "Rejected",
  },
  REVIEW_REJECTED: {
    value: "REVIEW_REJECTED",
    label: "Review Rejected",
    filter: ["eao"],
    sortOrder: 13,
  },
  REVIEW_NOT_COMPLETED: {
    value: "REVIEW_NOT_COMPLETED",
    label: "Review Not Completed",
  },
  PARTIALLY_COMPLETED: {
    value: "PARTIALLY_COMPLETED",
    label: "Partially Completed",
  },
  COMPLETED: {
    value: "COMPLETED",
    label: "Completed",
  },
  SUBMITTED: {
    value: "SUBMITTED",
    label: "Submitted",
    filter: ["proponent"],
    sortOrder: 3,
  },
  NEW: {
    value: "NEW",
    label: "New",
    filter: ["proponent"],
    sortOrder: 1,
  },
  IN_PROGRESS: {
    value: "IN_PROGRESS",
    label: "In Progress",
    filter: ["proponent"],
    sortOrder: 2,
  },
  NEW_SUBMISSION: {
    value: "NEW_SUBMISSION",
    label: "New Submission",
    filter: ["eao"],
    sortOrder: 1,
  },
  UNDER_CONSULTATION_CHECK: {
    value: "UNDER_CONSULTATION_CHECK",
    label: "Under Consultation Check",
    filter: ["proponent", "eao"],
    sortOrder: 4,
  },
  PASSED_CONSULTATION_CHECK: {
    value: "PASSED_CONSULTATION_CHECK",
    label: "Passed Consultation Check",
    filter: ["proponent", "eao"],
    sortOrder: 5,
  },
  CREATED: {
    value: "CREATED",
    label: "Created",
  },
  ACCEPTED: {
    value: "ACCEPTED",
    label: "Accepted",
  },
  SATISFIED: {
    value: "SATISFIED",
    label: "Satisfied",
  },
  AWAITING_MANAGER_APPROVAL: {
    value: "AWAITING_MANAGER_APPROVAL",
    label: "Awaiting Manager Approval",
    filter: ["eao"],
    sortOrder: 7,
  },
  FAILED_CONSULTATION_CHECK: {
    value: "FAILED_CONSULTATION_CHECK",
    label: "Failed Consultation Check",
    filter: ["eao"],
    sortOrder: 6,
  },
  PROVIDED: { value: "PROVIDED", label: "Provided" },
  REVIEWED: {
    value: "REVIEWED",
    label: "Reviewed",
  },
  INTERNAL_VERIFICATION: {
    value: "INTERNAL_VERIFICATION",
    label: "Internal Verification",
  },
  VERIFIED: {
    value: "VERIFIED",
    label: "Verified",
  },
  REQUESTED_BY_EAO: {
    value: "REQUESTED_BY_EAO",
    label: "Requested by EAO",
  },
  READY_FOR_ACKNOWLEDGEMENT: {
    value: "READY_FOR_ACKNOWLEDGEMENT",
    label: "Ready for Acknowledgement",
  },
  ACKNOWLEDGED: {
    value: "ACKNOWLEDGED",
    label: "Acknowledged",
  },
  READY_FOR_APPROVAL: {
    value: "READY_FOR_APPROVAL",
    label: "Ready for Decision",
  },
  NOT_APPROVED: {
    value: "NOT_APPROVED",
    label: "Not Approved",
  },
  NOT_ACCEPTED: {
    value: "NOT_ACCEPTED",
    label: "Not Accepted",
  },
  WITHDRAWN: {
    value: "WITHDRAWN",
    label: "Withdrawn",
  },
  UPLOADED_BY_EAO: {
    value: "UPLOADED_BY_EAO",
    label: "Uploaded by EAO",
  },
};

export type PackageStatusFilterValue =
  | PackageStatus
  | NonCanonicalPackageStatus;

export const EAO_PACKAGE_STATUS_FILTERS = {
  ...buildRoleFilters(PACKAGE_STATUS, "eao"),
  ...buildRoleFilters(NON_CANONICAL_PACKAGE_STATUS, "eao"),
};

export const PROPONENT_PACKAGE_STATUS_FILTERS = {
  ...buildRoleFilters(PACKAGE_STATUS, "proponent"),
  ...buildRoleFilters(NON_CANONICAL_PACKAGE_STATUS, "proponent"),
};

export type SubmissionPackageMeta = Record<string, any>;

export type PackageVersion = {
  id: number;
  package_id: number;
  version: number;
  original_package_id: number;
  is_approved: boolean;
  is_enforceable: boolean;
  is_latest: boolean;
};

export type SubmissionPackage = {
  id: number;
  name: string;
  description?: string;
  status: PackageStatus[];
  submitted_on?: string;
  last_submitted_on?: string | null;
  completed_on?: string;
  submitted_by?: string;
  type_id: number;
  type: PackageType;
  items: Array<SubmissionItem>;
  account_project_id: number;
  account_project_work?: AccountProjectWork;
  // The current staff user's role on the package's work; null when not a work package or not synced yet.
  staff_work_role?: StaffWorkRole | null;
  // True when the current staff user has an active assignment on the package's work.
  has_work_assignment?: boolean;
  archived_on?: string | null;
  is_other_reports?: boolean;
  report_groups?: {
    id: number;
    report_name: string;
    condition_reference: string;
    phase: string;
    frequency?: string | null;
    submitted_on: string;
  }[];
  other_reports_summary?: {
    report_name: string;
    submitted_on: string;
    status: "SUBMITTED" | "VERIFIED" | "UPLOADED_BY_EAO";
    needs_verification: boolean;
  } | null;
  project_report?: ProjectReport | null;
  meta?: SubmissionPackageMeta;
  days_since_submission?: number;
  internal_staff_documents?: InternalStaffDocument[];
  review_status?: NonCanonicalPackageStatus;
  update_requests: Array<UpdateRequest>;
  all_update_requests: Array<UpdateRequest>;
  version: PackageVersion;
  enforceable?: boolean;
  // Computed by the backend with the same rules the withdraw endpoint enforces.
  can_withdraw?: boolean;
  can_delete?: boolean;
};

/**
 * Whether the proponent has withdrawn the package. A withdrawn package is closed: staff can no longer
 * verify, acknowledge, decide or send update requests on it. Mirrors Package.is_withdrawn in the API.
 */
export const isPackageWithdrawn = (
  submissionPackage?: Pick<SubmissionPackage, "status"> | null,
): boolean =>
  Boolean(submissionPackage?.status?.includes(PACKAGE_STATUS.WITHDRAWN.value));

/**
 * Whether staff may still send an update request on the package. A withdrawn package is closed, and an
 * acknowledged package of approval
 * type A or B is locked, so Request Update is not offered. Mirrors the API check in
 * PackageService._get_and_validate_package_for_update_request.
 */
export const canRequestUpdate = (
  submissionPackage?: Pick<SubmissionPackage, "status" | "type"> | null,
): boolean => {
  if (isPackageWithdrawn(submissionPackage)) return false;
  const isAcknowledged = Boolean(
    submissionPackage?.status?.includes(PACKAGE_STATUS.ACKNOWLEDGED.value),
  );
  return !(isAcknowledged && locksOnAcknowledgement(submissionPackage?.type));
};
