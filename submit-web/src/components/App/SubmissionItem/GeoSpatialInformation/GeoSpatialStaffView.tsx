import { S3_FOLDER } from "@/models/documentUploadConfig";
import { GEO_ACCEPTED_FILE_TYPES, getGeoUploadLayout } from "./geoUploadLayout";
import { useState, useMemo, useCallback, lazy, Suspense } from "react";
import { Navigate, useParams } from "@tanstack/react-router";
import { useGetAccountProjectForStaff } from "@/hooks/api/useProjects";
import { SubmissionFormContainer } from "@/components/App/SubmissionItem/SubmissionFormContainer";
import { BCDesignTokens } from "epic.theme";
import { Grid } from "@mui/material";
import {
  GenericDocumentUploadSection,
  UploadSectionConfig,
} from "@/components/App/DocumentUpload/GenericDocumentUploadSection";

import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { getSubmissionItemForStaffQueryOptions } from "@/hooks/api/useItems";
import { SectionUpdateRequestPanel } from "@/components/App/SubmissionItem/SectionUpdateRequestPanel";
import { PendingRequest, SentRequest } from "@/components/App/SubmissionItem/SectionUpdateRequestPanel/types";
import { getSubmissionPackageQueryOptions, useCreatePackageUpdateRequest } from "@/hooks/api/usePackages";
import { SubmissionPackage, canRequestUpdate } from "@/models/Package";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useGetGeoUploads, GeoUpload } from "@/hooks/api/useGeo";
import {
  Submission,
} from "@/models/Submission";
import { UploadIntro } from "@/components/App/DocumentUpload/UploadIntro";

const MapPreviewModal = lazy(() =>
  import("@/components/App/Map/MapPreviewModal").then((m) => ({
    default: m.MapPreviewModal,
  })),
);

export const GeoSpatialStaffView = () => {
  const {
    projectId: accountProjectIdParam,
    submissionPackageId,
    submissionId: submissionItemId,
  } = useParams({
    from: "/staff/_staffLayout/projects/$projectId/_projectLayout/submission-packages/$submissionPackageId/_submissionLayout/submissions/$submissionId",
  });

  const accountProjectId = Number(accountProjectIdParam);
  const submissionId = Number(submissionItemId);

  const { data: accountProject } = useGetAccountProjectForStaff({
    accountProjectId,
  });

  const { data: submissionItem } = useSuspenseQuery(
    getSubmissionItemForStaffQueryOptions({ itemId: submissionId }),
  );

  const queryClient = useQueryClient();
  const submissionPackage = queryClient.getQueryData<SubmissionPackage>(
    getSubmissionPackageQueryOptions({
      packageId: Number(submissionPackageId),
    }).queryKey,
  );

  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [previewUpload, setPreviewUpload] = useState<GeoUpload | null>(null);
  const [previewDocument, setPreviewDocument] = useState<Submission | null>(null);

  const { mutateAsync: createUpdateRequest, isPending: isCreatingRequest } =
    useCreatePackageUpdateRequest({ packageId: Number(submissionPackageId), accountProjectId });

  const { data: geoUploads } = useGetGeoUploads({
    itemId: submissionId,
    autoRefetch: true,
  });
  const uploads = geoUploads as unknown as GeoUpload[];

  const uploadConfig = submissionItem.type?.upload_config;
  const layout = useMemo(() => getGeoUploadLayout(uploadConfig), [uploadConfig]);
  const documentUploadSections: UploadSectionConfig[] = useMemo(
    () => [
      {
        name: "geospatial",
        label: layout.label,
        heading: layout.heading,
        tableHeader: layout.tableHeader,
        description: layout.description,
        destination: S3_FOLDER.GEOSPATIAL,
        acceptedFileTypes: GEO_ACCEPTED_FILE_TYPES,
        acceptedFileTypesCriteria: "Must contain shape files",
        onDocumentClick: (documentItem) => {
          const url = documentItem.submitted_document?.url;
          if (!url) return;
          const upload = uploads?.find((u) => u.raw_s3_key === url);

          if (!upload) {
            notify.error("Preview is not available for this file.");
            return;
          }

          if (upload.status === "ready" || upload.status === "failed") {
            setPreviewUpload(upload);
            setPreviewDocument(documentItem);
          } else if (upload.status === "processing") {
            notify.info("Geospatial processing is in progress. Please wait.");
          } else {
            notify.error(
              upload.error_message || "Processing failed for this file.",
            );
          }
        },
      },
    ],
    [uploads, layout],
  );

  const sentRequests: SentRequest[] = useMemo(() => {
    if (!submissionPackage?.update_requests) return [];

    return submissionPackage.update_requests
      .filter((req) => req.active && req.submission_item_types.includes(submissionItem.type_id))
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

  const handleFlagSection = useCallback((itemTypeId: number, itemTypeName: string) => {
    setPendingRequests((prev) => {
      const exists = prev.find((r) => r.itemTypeId === itemTypeId);
      if (exists) return prev;
      return [...prev, { itemTypeId, itemTypeName, reason: "" }];
    });
  }, []);

  const handleRemoveFlag = useCallback((itemTypeId: number) => {
    setPendingRequests((prev) => prev.filter((r) => r.itemTypeId !== itemTypeId));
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

  if (!accountProject) return <Navigate to="/error" />;
  if (!submissionPackage) return <Navigate to="/error" />;


  return (
    <SubmissionFormContainer>
      <Grid container spacing={BCDesignTokens.layoutMarginMedium}>
        {layout.intro && (
          <Grid size={12}>
            <UploadIntro intro={layout.intro} />
          </Grid>
        )}
        <Grid size={12}>
          <GenericDocumentUploadSection
            sections={documentUploadSections}
            title={layout.title}
            onRequestUpdate={
              canRequestUpdate(submissionPackage) ? handleFlagSection : undefined
            }
            itemTypeId={submissionItem.type_id}
            itemTypeName={submissionItem.type.name}
          />
        </Grid>

        <Suspense fallback={null}>
          <MapPreviewModal
            uploadId={previewUpload?.id ?? null}
            documentItem={previewDocument}
            fileSizeKb={previewUpload?.file_size_kb}
            status={previewUpload?.status}
            errorMessage={previewUpload?.error_message}
            validationErrors={previewUpload?.validation_errors}
            open={Boolean(previewUpload || previewDocument)}
            onClose={() => {
              setPreviewUpload(null);
              setPreviewDocument(null);
            }}
          />
        </Suspense>

        {(pendingRequests.length > 0 || sentRequests.length > 0) && (
          <Grid size={12}>
            <SectionUpdateRequestPanel
              pendingRequests={pendingRequests}
              sentRequests={sentRequests}
              onRemoveFlag={handleRemoveFlag}
              onSendRequests={handleSendRequests}
              onUpdateNote={handleUpdateNote}
              isLoading={isCreatingRequest}
              packageId={Number(submissionPackageId)}
            />
          </Grid>
        )}
      </Grid>
    </SubmissionFormContainer>
  );
};
