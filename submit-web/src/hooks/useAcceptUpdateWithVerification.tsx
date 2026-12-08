import { ReactNode, useCallback } from "react";
import AcceptUpdateModal from "@/components/App/Submission/Modals/AcceptUpdateModal";
import { useHasRole } from "@/hooks/common";
import { AcceptUpdateOptions } from "@/hooks/useUpdateRequests";
import { SubmissionPackage } from "@/models/Package";
import { EPIC_SUBMIT_ROLE } from "@/models/Role";
import {
  getUnverifiedChanges,
  UnverifiedChange,
} from "@/utils/unverifiedChanges";

interface UseAcceptUpdateWithVerificationOptions {
  submissionPackage?: SubmissionPackage;
  acceptUpdate: (
    updateRequestId: number,
    options?: AcceptUpdateOptions,
  ) => void | Promise<void>;
  openModal: (content: ReactNode) => void;
  closeModal: () => void;
}

const verifiedMessage = (count: number) =>
  `Update accepted and ${count} ${count === 1 ? "document" : "documents"} verified`;

export function useAcceptUpdateWithVerification({
  submissionPackage,
  acceptUpdate,
  openModal,
  closeModal,
}: UseAcceptUpdateWithVerificationOptions) {
  const hasGISPermissions = useHasRole(EPIC_SUBMIT_ROLE.gis_extended_edit);

  return useCallback(
    (updateRequestId: number) => {
      if (!submissionPackage?.account_project_work) {
        acceptUpdate(updateRequestId);
        return;
      }

      const unverifiedChanges = getUnverifiedChanges(submissionPackage);
      const isBlocked = (change: UnverifiedChange) =>
        change.isGeospatial && !hasGISPermissions;
      const documents = unverifiedChanges.filter((change) => !isBlocked(change));
      const geospatialDocuments = unverifiedChanges.filter(isBlocked);

      openModal(
        <AcceptUpdateModal
          documents={documents}
          geospatialDocuments={geospatialDocuments}
          onConfirm={(verifyDocuments) => {
            acceptUpdate(updateRequestId, {
              verifyDocuments,
              successMessage: verifyDocuments
                ? verifiedMessage(documents.length)
                : "Update accepted",
            });
          }}
          onCancel={closeModal}
        />,
      );
    },
    [submissionPackage, hasGISPermissions, acceptUpdate, openModal, closeModal],
  );
}
