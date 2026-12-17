import {
  StatusChip,
  StatusChipProps,
  StatusChipTheme,
} from "@/components/Shared/StatusChip";
import { NonCanonicalPackageStatus, PackageStatus } from "@/models/Package";

// Map statuses to labels and themes
type StyleProps = {
  label: string;
  theme: StatusChipTheme;
  // Overrides the theme colors for statuses with their own specified palette.
  customColors?: StatusChipProps["customColors"];
};

// Ready for Acknowledgement uses its own purple palette.
const READY_FOR_ACKNOWLEDGEMENT_COLORS = {
  border: "#6a54a3",
  background: "#DAD4E8",
};

const statusMap: Record<PackageStatus | NonCanonicalPackageStatus, StyleProps> =
  {
    APPROVED: { label: "Approved", theme: "success" },
    ACCEPTED: { label: "Accepted", theme: "success" },
    SATISFIED: { label: "Satisfied", theme: "success" },
    REVIEWED: { label: "Reviewed", theme: "success" },
    PROVIDED: { label: "Provided", theme: "success" },
    COMPLETED: { label: "Completed", theme: "success" },
    REVIEW_COMPLETED: { label: "Review Completed", theme: "success" },
    PASSED_CONSULTATION_CHECK: {
      label: "Passed Consultation Check",
      theme: "success",
    },
    NO_REVISION_REQUIRED: {
      label: "No Revision Required",
      theme: "success",
    },
    VERIFIED: { label: "Verified", theme: "success" },
    ACKNOWLEDGED: { label: "Acknowledged", theme: "success" },

    IN_PROGRESS: { label: "In Progress", theme: "warning" },
    IN_REVIEW: { label: "In Review", theme: "info" },
    UNDER_REVIEW: { label: "Under Review", theme: "info" },
    UNDER_CONSULTATION_CHECK: {
      label: "Under Consultation Check",
      theme: "info",
    },
    SUBMITTED: { label: "Submitted", theme: "info" },
    RESUBMITTED: { label: "Resubmitted", theme: "purple" },

    REVIEW_REJECTED: {
      label: "Review Rejected",
      theme: "danger",
    },
    REJECTED: {
      label: "Rejected",
      theme: "danger",
    },
    FAILED_CONSULTATION_CHECK: {
      label: "Failed Consultation Check",
      theme: "danger",
    },
    NOT_APPROVED: { label: "Not Approved", theme: "danger" },
    NOT_ACCEPTED: { label: "Not Accepted", theme: "danger" },

    REVIEW_NOT_COMPLETED: {
      label: "Review Not Completed",
      theme: "warning",
    },
    PARTIALLY_COMPLETED: { label: "Partially Completed", theme: "warning" },
    REQUESTED_BY_EAO: {
      label: "Requested by EAO",
      theme: "warning",
    },
    INTERNAL_VERIFICATION: { label: "Internal Verification", theme: "warning" },
    WITHDRAWN: { label: "Withdrawn", theme: "warning" },

    NEW: { label: "New", theme: "decision" },
    NEW_SUBMISSION: { label: "New Submission", theme: "purple" },

    AWAITING_MANAGER_APPROVAL: {
      label: "Awaiting Manager Approval",
      theme: "purple",
    },
    UPDATE_REQUESTED: {
      label: "Update Requested",
      theme: "orange",
    },
    REVISION_REQUIRED: {
      label: "Revision Required",
      theme: "orange",
    },
    REVISION_REQUESTED: {
      label: "Revision Requested",
      theme: "orange",
    },

    UPDATED: { label: "Updated", theme: "purple" },
    READY_FOR_ACKNOWLEDGEMENT: {
      label: "Ready for Acknowledgement",
      theme: "purple",
      customColors: READY_FOR_ACKNOWLEDGEMENT_COLORS,
    },
    READY_FOR_APPROVAL: { label: "Ready for Approval", theme: "purple" },

    CREATED: { label: "Created", theme: "neutral" },
    UPLOADED_BY_EAO: { label: "Uploaded by EAO", theme: "neutral" },
  };

type PackageStatusChipProps = Readonly<{
  status: PackageStatus | NonCanonicalPackageStatus;
  label?: string;
}>;

export default function PackageStatusChip({
  status,
  label = "",
}: PackageStatusChipProps) {
  const config = statusMap[status];

  if (!config || !config.label) {
    return null;
  }

  return (
    <StatusChip
      label={label ? label : config.label}
      theme={config.theme}
      customColors={config.customColors}
    />
  );
}
