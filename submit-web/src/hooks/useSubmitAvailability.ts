import { useMemo } from "react";
import {
  PACKAGE_STATUS,
  PackageStatus,
  SubmissionPackage,
  locksOnAcknowledgement,
} from "@/models/Package";
import { UPDATE_REQUEST_STATUS } from "@/models/UpdateRequest";
import { SUBMISSION_STATUS } from "@/models/Submission";

// Terminal statuses: the package is closed to further uploads and submissions.
const CLOSED_STATUSES: PackageStatus[] = [
  PACKAGE_STATUS.APPROVED.value,
  PACKAGE_STATUS.ACCEPTED.value,
  PACKAGE_STATUS.REJECTED.value,
  PACKAGE_STATUS.NOT_APPROVED.value,
  PACKAGE_STATUS.NOT_ACCEPTED.value,
];

interface SubmitAvailability {
  isSubmitDisabled: boolean;
  isPackageWithdrawn: boolean;
  isPackageSubmitted: boolean;
  isPackageAcknowledged: boolean;
  hasUpdatedItems: boolean;
  pendingRequests: SubmissionPackage["update_requests"];
  openRequests: SubmissionPackage["update_requests"];
}

export function useSubmitAvailability(
  submissionPackage: SubmissionPackage | undefined,
): SubmitAvailability {
  const isPackageSubmitted = Boolean(submissionPackage?.submitted_on);

  const isPackageAcknowledged = Boolean(
    submissionPackage?.status.includes(PACKAGE_STATUS.ACKNOWLEDGED.value),
  );

  const isLockedOnAcknowledgement = locksOnAcknowledgement(
    submissionPackage?.type,
  );

  const isPackageWithdrawn = Boolean(
    submissionPackage?.status.includes(PACKAGE_STATUS.WITHDRAWN.value),
  );

  const pendingRequests = useMemo(
    () =>
      submissionPackage?.update_requests.filter(
        (req) =>
          req.status === UPDATE_REQUEST_STATUS.PENDING_REVIEW.value &&
          req.active,
      ) || [],
    [submissionPackage?.update_requests],
  );

  const openRequests = useMemo(
    () =>
      submissionPackage?.update_requests.filter(
        (req) =>
          req.status === UPDATE_REQUEST_STATUS.OPEN.value && req.active,
      ) || [],
    [submissionPackage?.update_requests],
  );

  const hasUpdatedItems = Boolean(
    submissionPackage?.items.some((item) =>
      item.submissions.some(
        (submission) =>
          submission.is_updated &&
          submission.status === SUBMISSION_STATUS.PENDING,
      ),
    ),
  );

  const isWorkPackage = Boolean(submissionPackage?.account_project_work);
  const isPackageClosed =
    Boolean(submissionPackage?.completed_on) ||
    CLOSED_STATUSES.some((s) => submissionPackage?.status.includes(s));

  const isSubmitDisabled = useMemo(() => {
    // Once acknowledged (or withdrawn), only an open update request allows a
    // resubmission, even when new documents were added. Mirrors the backend.
    if (isPackageWithdrawn) return true;
    // Decided or completed packages accept no further uploads or submissions.
    if (isPackageClosed) return true;
    if (isPackageAcknowledged && openRequests.length === 0) return true;
    // Types A and B are locked once acknowledged, even if an update request is still open.
    if (isPackageAcknowledged && isLockedOnAcknowledgement) return true;

    if (hasUpdatedItems) return false;

    // Rule 1: Work packages before acknowledgement can always resubmit
    if (isWorkPackage && !isPackageAcknowledged) return false;

    // Rule 2: Work packages after acknowledgement need open requests
    // Rule 3: MP/IEM packages always need open requests
    return (
      (isPackageSubmitted &&
        pendingRequests.length === 0 &&
        openRequests.length === 0) ||
      (isPackageAcknowledged && openRequests.length === 0)
    );
  }, [
    isPackageSubmitted,
    pendingRequests.length,
    openRequests.length,
    isPackageAcknowledged,
    isLockedOnAcknowledgement,
    isPackageWithdrawn,
    isPackageClosed,
    hasUpdatedItems,
    isWorkPackage,
  ]);

  return {
    isSubmitDisabled,
    isPackageWithdrawn,
    isPackageSubmitted,
    isPackageAcknowledged,
    hasUpdatedItems,
    pendingRequests,
    openRequests,
  };
}
