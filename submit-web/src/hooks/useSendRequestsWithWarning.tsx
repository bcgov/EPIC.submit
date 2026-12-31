import { ReactNode, useCallback } from "react";
import UnverifiedChangesModal from "@/components/App/Submission/Modals/UnverifiedChangesModal";
import { SubmissionPackage } from "@/models/Package";
import { getUnverifiedChanges } from "@/utils/unverifiedChanges";

interface UseSendRequestsWithWarningOptions {
  submissionPackage?: SubmissionPackage;
  sendRequests: () => void | Promise<void>;
  openModal: (content: ReactNode) => void;
  closeModal: () => void;
}

/**
 * Wraps "Send Request to Proponent". When documents still show "New Document"
 * or "New Version", the "Unverified Changes" modal opens first. Cancelling only
 * closes the modal: the pending requests (flagged sections and Request Notes)
 * live in useUpdateRequests and are untouched until the request is sent. The
 * list is read from the latest package data on every click.
 */
export function useSendRequestsWithWarning({
  submissionPackage,
  sendRequests,
  openModal,
  closeModal,
}: UseSendRequestsWithWarningOptions) {
  return useCallback(() => {
    const unverifiedChanges = getUnverifiedChanges(submissionPackage);
    if (unverifiedChanges.length === 0) {
      sendRequests();
      return;
    }

    openModal(
      <UnverifiedChangesModal
        documents={unverifiedChanges}
        onConfirm={() => {
          sendRequests();
        }}
        onCancel={closeModal}
      />,
    );
  }, [submissionPackage, sendRequests, openModal, closeModal]);
}
