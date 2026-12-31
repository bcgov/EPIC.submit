import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { getObjectFromS3 } from "@/components/Shared/Table/utils";
import {
  PACKAGE_STATUS,
  PackageType,
  SubmissionPackage,
  isNamedSubmissionType,
  isPackageWithdrawn,
} from "@/models/Package";
import { Submission, SUBMISSION_STATUS } from "@/models/Submission";
import { isAxiosError } from "axios";
import { useUpdateSubmissionStatus } from "./api/useSubmissions";
import { useState } from "react";
import { useIsNewVersion } from "./useIsNewVersion";

interface UseDocumentRowOptions {
  documentSubmission: Submission;
  submissionPackage?: SubmissionPackage;
  packageType?: PackageType;
}

export function useDocumentRow({
  documentSubmission,
  submissionPackage,
  packageType,
}: UseDocumentRowOptions) {
  const [pendingGetObject, setPendingGetObject] = useState(false);
  const [expanded, setExpanded] = useState(false);

  // ─── Derived State ────────────────────────────────────────────────────────

  const name = documentSubmission.submitted_document?.name || "";
  const url = documentSubmission.submitted_document?.url || "";

  const isPackageReadyForAcknowledgement = !!submissionPackage?.status.includes(
    PACKAGE_STATUS.READY_FOR_ACKNOWLEDGEMENT.value,
  );

  const isPackageAcknowledged = !!submissionPackage?.status.includes(
    PACKAGE_STATUS.ACKNOWLEDGED.value,
  );

  // Named submissions (Additional Information and the other type A types) are reviewed the same way.
  const isAdditionalInfo = isNamedSubmissionType(packageType);

  // A withdrawn package is closed: staff can no longer verify or undo a verification.
  const isWithdrawn = isPackageWithdrawn(submissionPackage);

  const showUndoVerificationButton =
    !isWithdrawn &&
    !isPackageAcknowledged &&
    documentSubmission.status === SUBMISSION_STATUS.VERIFIED;

  const showDefaultActionButton =
    !submissionPackage?.completed_on &&
    !submissionPackage?.account_project_work;

  const isNewVersion = useIsNewVersion({
    submission: documentSubmission,
  });

  // ─── Mutations ────────────────────────────────────────────────────────────

  const { mutateAsync: updateSubmissionStatus } = useUpdateSubmissionStatus({
    packageId: submissionPackage?.id,
  });

  // ─── Actions ──────────────────────────────────────────────────────────────

  const handleVerify = async () => {
    try {
      await updateSubmissionStatus({
        submissionId: documentSubmission.id,
        status: SUBMISSION_STATUS.VERIFIED,
      });
      notify.success("Document verified");
    } catch {
      notify.error("Failed to verify document");
    }
  };

  const handleUndoVerification = async () => {
    try {
      await updateSubmissionStatus({
        submissionId: documentSubmission.id,
        status: SUBMISSION_STATUS.SUBMITTED,
      });
      notify.success("Verification undone");
    } catch {
      notify.error("Failed to undo verification");
    }
  };

  const openDocument = async () => {
    try {
      if (documentSubmission.submitted_document?.is_virus_rejected) return;
      if (pendingGetObject) return;
      setPendingGetObject(true);
      await getObjectFromS3({ name, url });
    } catch (error) {
      const errorMessage = isAxiosError(error)
        ? (error.response?.data?.message ?? "Failed to download document")
        : "Failed to download document";
      notify.error(errorMessage);
    } finally {
      setPendingGetObject(false);
    }
  };

  return {
    pendingGetObject,
    expanded,
    setExpanded,
    isPackageReadyForAcknowledgement,
    isAdditionalInfo,
    isWithdrawn,
    showUndoVerificationButton,
    showDefaultActionButton,
    isNewVersion,
    handleVerify,
    handleUndoVerification,
    openDocument,
  };
}
