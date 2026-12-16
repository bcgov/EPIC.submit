import {
  StatusEntry,
  FILTER_GROUPS,
  expandStatusFilters,
  buildRoleFilters,
} from "./Status";

export { FILTER_GROUPS, expandStatusFilters };

// NonCanonicalSubmissionStatus are just for display purpose, they are not canonical business statuses
export type NonCanonicalSubmissionStatus =
  | "PENDING_MANAGER_REVIEW"
  | "REVISION_REQUIRED"
  | "REVISION_REQUESTED"
  | "UPDATED"
  | "UPDATE_REQUESTED"
  | "NO_REVISION_REQUIRED"
  | "PREVIOUSLY_FAILED"
  | "NEW_VERSION"
  | "NEW_DOCUMENT"
  | "FAILED"
  | "FLAGGED_FOR_UPDATE";

export const NON_CANONICAL_SUBMISSION_STATUS = Object.freeze<
  Record<NonCanonicalSubmissionStatus, NonCanonicalSubmissionStatus>
>({
  PENDING_MANAGER_REVIEW: "PENDING_MANAGER_REVIEW",
  UPDATE_REQUESTED: "UPDATE_REQUESTED",
  REVISION_REQUIRED: "REVISION_REQUIRED",
  NEW_VERSION: "NEW_VERSION",
  NEW_DOCUMENT: "NEW_DOCUMENT",
  REVISION_REQUESTED: "REVISION_REQUESTED",
  UPDATED: "UPDATED",
  FAILED: "FAILED",
  NO_REVISION_REQUIRED: "NO_REVISION_REQUIRED",
  PREVIOUSLY_FAILED: "PREVIOUSLY_FAILED",
  FLAGGED_FOR_UPDATE: "FLAGGED_FOR_UPDATE",
});

export type SubmissionItemStatus =
  | "NEW_SUBMISSION"
  | "NEW"
  | "COMPLETED"
  | "PARTIALLY_COMPLETED"
  | "SUBMITTED"
  | "REVIEW_REJECTED"
  | "REVIEW_NOT_COMPLETED"
  | "FAILED_CONSULTATION_CHECK"
  | "PASSED_CONSULTATION_CHECK"
  | "REVISION_REQUIRED"
  | "APPROVED"
  | "REVIEWED"
  | "PROVIDED"
  | "ACCEPTED"
  | "SATISFIED"
  | "UPDATE_REQUESTED"
  | "UPDATED"
  | "AWAITING_MANAGER_APPROVAL"
  | "REVISION_REQUESTED"
  | "NO_REVISION_REQUIRED"
  | "UNDER_REVIEW"
  | "NOT_APPLICABLE"
  | "UNDER_CONSULTATION_CHECK"
  | "ACKNOWLEDGED"
  | "NOT_APPROVED"
  | "WITHDRAWN";

export type SubmissionFilterRole = "eao" | "proponent";

export const SUBMISSION_ITEM_STATUS: Record<
  SubmissionItemStatus,
  StatusEntry<SubmissionItemStatus>
> = {
  NOT_APPLICABLE: {
    value: "NOT_APPLICABLE",
    label: "Not Applicable",
  },
  NEW_SUBMISSION: {
    value: "NEW_SUBMISSION",
    label: "New Submission",
    filter: ["eao"],
    sortOrder: 1,
  },
  NEW: {
    value: "NEW",
    label: "New",
    filter: ["proponent"],
    sortOrder: 1,
  },
  COMPLETED: {
    value: "COMPLETED",
    label: "Completed",
    // filter: ["proponent"],
    sortOrder: 7,
  },
  PARTIALLY_COMPLETED: {
    value: "PARTIALLY_COMPLETED",
    label: "Partially Completed",
    filter: ["proponent"],
    sortOrder: 5,
  },
  SUBMITTED: {
    value: "SUBMITTED",
    label: "Submitted",
    filter: ["proponent"],
    sortOrder: 6,
  },
  PASSED_CONSULTATION_CHECK: {
    value: "PASSED_CONSULTATION_CHECK",
    label: "Passed Consultation Check",
    filter: ["eao", "proponent"],
    sortOrder: 9,
  },
  REVIEW_REJECTED: {
    value: "REVIEW_REJECTED",
    label: "Review Rejected",
    filter: ["proponent"],
  },
  REVIEW_NOT_COMPLETED: {
    value: "REVIEW_NOT_COMPLETED",
    label: "Review Not Completed",
  },
  FAILED_CONSULTATION_CHECK: {
    value: "FAILED_CONSULTATION_CHECK",
    label: "Failed Consultation Check",
    filter: ["eao"],
    sortOrder: 8,
  },
  APPROVED: {
    value: "APPROVED",
    label: "Approved",
    filter: ["eao", "proponent"],
    sortOrder: 13,
  },
  REVISION_REQUIRED: {
    value: "REVISION_REQUIRED",
    label: "Revision Required",
    filter: ["proponent"],
    sortOrder: 4,
  },
  PROVIDED: {
    value: "PROVIDED",
    label: "Provided",
    filter: ["eao", "proponent"],
    sortOrder: 13,
  },
  REVIEWED: {
    value: "REVIEWED",
    label: "Reviewed",
    filter: ["eao", "proponent"],
    sortOrder: 10,
  },
  ACCEPTED: {
    value: "ACCEPTED",
    label: "Accepted",
    filter: ["eao", "proponent"],
    sortOrder: 11,
  },
  SATISFIED: {
    value: "SATISFIED",
    label: "Satisfied",
    filter: ["eao", "proponent"],
    sortOrder: 12,
  },
  UPDATE_REQUESTED: {
    value: "UPDATE_REQUESTED",
    label: "Update Requested",
    filter: ["eao", "proponent"],
    sortOrder: 3,
  },
  UPDATED: {
    value: "UPDATED",
    label: "Updated",
    filter: ["eao", "proponent"],
    sortOrder: 2,
  },
  AWAITING_MANAGER_APPROVAL: {
    value: "AWAITING_MANAGER_APPROVAL",
    label: "Awaiting Manager Approval",
    filter: ["eao"],
    sortOrder: 7,
  },
  REVISION_REQUESTED: {
    value: "REVISION_REQUESTED",
    label: "Revision Requested",
    filter: ["eao"],
    sortOrder: 6,
  },
  NO_REVISION_REQUIRED: {
    value: "NO_REVISION_REQUIRED",
    label: "No Revision Required",
  },
  UNDER_REVIEW: {
    value: "UNDER_REVIEW",
    label: "Under Review",
    filter: ["eao"],
    sortOrder: 4,
  },
  UNDER_CONSULTATION_CHECK: {
    value: "UNDER_CONSULTATION_CHECK",
    label: "Under Consultation Check",
    filter: ["eao"],
    sortOrder: 5,
  },
  ACKNOWLEDGED: {
    value: "ACKNOWLEDGED",
    label: "Acknowledged",
    filter: ["eao"],
  },
  NOT_APPROVED: {
    value: "NOT_APPROVED",
    label: "Not Approved",
    filter: ["eao", "proponent"],
  },
  WITHDRAWN: {
    value: "WITHDRAWN",
    label: "Withdrawn",
  },
};

export const EAO_SUBMISSION_ITEM_FILTERS = buildRoleFilters(
  SUBMISSION_ITEM_STATUS,
  "eao",
);

export const PROPONENT_SUBMISSION_ITEM_FILTERS = buildRoleFilters(
  SUBMISSION_ITEM_STATUS,
  "proponent",
);

export type SubmittedForm = {
  id: number;
  submission_json: {
    [x: string]: unknown;
  };
};

export type SubmissionType = "FORM" | "DOCUMENT" | "BUSINESS_DATA";

export const SUBMISSION_TYPE: Record<SubmissionType, SubmissionType> = {
  FORM: "FORM",
  DOCUMENT: "DOCUMENT",
  BUSINESS_DATA: "BUSINESS_DATA",
};

export type DocumentSubmission = {
  id: number;
  name: string;
  url: string;
  folder: string;
  is_virus_rejected: boolean;
};

export type SubmissionStatus =
  | "SUBMITTED"
  | "REJECTED"
  | "APPROVED"
  | "PENDING"
  | "VERIFIED"
  | "ACKNOWLEDGED";

export const SUBMISSION_STATUS = Object.freeze<
  Record<SubmissionStatus, SubmissionStatus>
>({
  SUBMITTED: "SUBMITTED",
  REJECTED: "REJECTED",
  APPROVED: "APPROVED",
  PENDING: "PENDING",
  VERIFIED: "VERIFIED",
  ACKNOWLEDGED: "ACKNOWLEDGED",
});

export const SUBMISSION_SORT_ORDER = Object.freeze({
  MAIN_DOCUMENT: 0,
  SUPPORTING_DOCUMENT: 1,
});

export type Submission = {
  report_group_id?: number | null;
  id: number;
  item_id: number;
  version: string;
  minor_version: number;
  major_version: number;
  type: SubmissionType;
  submitted_document?: DocumentSubmission;
  submitted_document_id?: number;
  submitted_form?: SubmittedForm;
  created_date: string;
  submitted_by: string;
  status: SubmissionStatus;
  is_updated: boolean;
  sort_order: number;
  // True when the document was uploaded by EAO staff rather than sent by the
  // Regulated Party. Absent/undefined means the document is treated as
  // Regulated-Party-sent.
  is_eao_uploaded?: boolean;
  // YYYY-MM-DD date the EAO received an EAO-uploaded document. It shows as the
  // Date Submitted; null/absent for documents the Regulated Party submitted.
  received_date?: string | null;
};

export type SubmittedDocument = {
  id: number;
  name: string;
  url: string;
  project_name: string;
  status: string;
  submitted_on: string;
  version: string;
};

export type PaginatedSubmittedDocument = {
  id: number;
  name: string;
  url: string;
  work: string;
  phase: string;
  version: string;
  submitted_on: string;
  status: string;
  root_submission_id: number;
  is_virus_rejected: boolean;
};

export type PaginatedDocumentsResponse = {
  items: PaginatedSubmittedDocument[];
  total: number;
  page: number;
  size: number;
};
