import { useCallback, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getSubmissionPackageQueryOptions,
  useCreatePackageUpdateRequest,
} from "@/hooks/api/usePackages";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import {
  PendingRequest,
  SentRequest,
} from "@/components/App/SubmissionItem/SectionUpdateRequestPanel/types";
import { SubmissionPackage } from "@/models/Package";
import { SubmissionItem } from "@/models/SubmissionItem";

type UseSectionUpdateRequestsParams = Readonly<{
  submissionItem: SubmissionItem;
  packageId: number;
  accountProjectId: number;
}>;

/** Staff flow for flagging an item and sending update requests to the proponent. */
export const useSectionUpdateRequests = ({
  submissionItem,
  packageId,
  accountProjectId,
}: UseSectionUpdateRequestsParams) => {
  const queryClient = useQueryClient();
  const submissionPackage = queryClient.getQueryData<SubmissionPackage>(
    getSubmissionPackageQueryOptions({ packageId }).queryKey,
  );

  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);

  const { mutateAsync: createUpdateRequest, isPending: isCreatingRequest } =
    useCreatePackageUpdateRequest({ packageId, accountProjectId });

  const sentRequests: SentRequest[] = useMemo(() => {
    if (!submissionPackage?.update_requests) return [];

    return submissionPackage.update_requests
      .filter(
        (req) =>
          req.active &&
          req.submission_item_types.includes(submissionItem.type_id),
      )
      .map((req) => ({
        updateRequestId: req.id,
        itemTypeId: submissionItem.type_id,
        itemTypeName: submissionItem.type.name,
        reason: req.reason || "",
        note: req.note || undefined,
        createdDate: req.created_date,
        createdBy: req.created_by || "Unknown",
        status: req.status,
      }));
  }, [submissionPackage?.update_requests, submissionItem]);

  const handleFlagSection = useCallback(
    (itemTypeId: number, itemTypeName: string) => {
      setPendingRequests((prev) => {
        const exists = prev.find((r) => r.itemTypeId === itemTypeId);
        if (exists) return prev;
        return [...prev, { itemTypeId, itemTypeName, reason: "" }];
      });
    },
    [],
  );

  const handleRemoveFlag = useCallback((itemTypeId: number) => {
    setPendingRequests((prev) =>
      prev.filter((r) => r.itemTypeId !== itemTypeId),
    );
  }, []);

  const handleUpdateNote = useCallback((itemTypeId: number, reason: string) => {
    setPendingRequests((prev) =>
      prev.map((r) => (r.itemTypeId === itemTypeId ? { ...r, reason } : r)),
    );
  }, []);

  const handleSendRequests = useCallback(async () => {
    if (!submissionPackage) return;

    try {
      for (const request of pendingRequests) {
        await createUpdateRequest({
          packageId: submissionPackage.id,
          data: {
            submission_item_types: [request.itemTypeId],
            reason: request.reason,
          },
        });
      }

      notify.success("Update requests sent successfully");
      setPendingRequests([]);

      await queryClient.invalidateQueries({
        queryKey: getSubmissionPackageQueryOptions({
          packageId: submissionPackage.id,
        }).queryKey,
      });
    } catch {
      notify.error("Failed to send update requests");
    }
  }, [pendingRequests, submissionPackage, createUpdateRequest, queryClient]);

  return {
    submissionPackage,
    pendingRequests,
    sentRequests,
    isCreatingRequest,
    handleFlagSection,
    handleRemoveFlag,
    handleUpdateNote,
    handleSendRequests,
  };
};
