import { UploadDestination } from "@/models/documentUploadConfig";
import { useCallback, useEffect, useMemo } from "react";
import { Box, Grid, Typography, Link } from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import { BCDesignTokens } from "epic.theme";
import { Navigate, useParams } from "@tanstack/react-router";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import {
  SUBMISSION_TYPE,
  Submission,
} from "@/models/Submission";
import { ControlledFileUpload } from "@/components/Shared/ControlledFormFields/ControlledFileUpload";
import { useQueryClient } from "@tanstack/react-query";
import { SubmissionItem } from "@/models/SubmissionItem";
import DocumentTable from "@/components/App/DocumentUpload/DocumentTable";
import { QUERY_KEY } from "@/hooks/api/constants";
import { getAccountProjectQueryOptions } from "@/hooks/api/useProjects";
import { AccountProject } from "@/models/Project";
import { camelCase } from "lodash";
import { useFileStore } from "@/store/fileStore";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { getSubmissionFolderName } from "@/components/Shared/Table/utils";
import {
  DEFAULT_ACCEPTED_FILE_TYPES,
  DEFAULT_MAX_FILE_SIZE_MB,
  GEO_MAX_FILE_SIZE_BYTES,
  GEO_MAX_FILE_SIZE_MB,
} from "@/utils/constants";
import { buildAccept } from "@/components/App/DocumentUpload/uploadAccept";
import { defaultTableHeader } from "@/components/App/Configurations/PackageTypes/uploadConfigUtils";
import { UploadSectionView } from "@/components/App/DocumentUpload/UploadSectionView";

export interface UploadSectionConfig {
  name: string;
  label: string;
  /** Table header; falls back to `label`. */
  tableHeader?: string;
  destination: UploadDestination;
  maxFiles?: number;
  maxFilesErrorMessage?: string;
  description?: string;
  acceptedFileTypes?: string[];
  acceptedFileTypesCriteria?: string;
  /** Shown verbatim as the section heading; without it the heading is "Upload {label}". */
  heading?: string;
  /** Largest accepted file in MB. Without it, geospatial sections use the geo limit and others are not limited. */
  maxFileSizeMb?: number;
  /** Treat the section as geospatial. Defaults to a section named "geospatial". */
  isGeoSpatial?: boolean;
  /** Show the built-in helper text when there is no description. Defaults to true. */
  showDefaultHelperText?: boolean;
  onDocumentClick?: (documentItem: Submission) => void;
  onUploadComplete?: (submission: Submission) => void;
}

interface GenericDocumentUploadSectionProps {
  sections: UploadSectionConfig[];
  title?: string;
  onRequestUpdate?: (itemTypeId: number, itemTypeName: string) => void;
  itemTypeId?: number;
  itemTypeName?: string;
}

export const GenericDocumentUploadSection: React.FC<
  GenericDocumentUploadSectionProps
> = ({ sections, title = "Document(s) Upload", onRequestUpdate, itemTypeId, itemTypeName }) => {
  const { submissionId: submissionItemId, projectId } = useParams({
    from: "/proponent/_proponentLayout/projects/$projectId/_projectLayout/submission-packages/$submissionPackageId/_submissionLayout/submissions/$submissionId",
  });

  const queryClient = useQueryClient();
  const submissionItem = queryClient.getQueryData<SubmissionItem>([
    QUERY_KEY.SUBMISSION_ITEM,
    Number(submissionItemId),
  ]);

  const getDocumentSubmissions = useCallback(() => {
    if (!submissionItem) return [];
    return submissionItem.submissions.filter(
      (submission) => submission.type === SUBMISSION_TYPE.DOCUMENT,
    );
  }, [submissionItem]);

  const accountProject = queryClient.getQueryData<AccountProject>(
    getAccountProjectQueryOptions(Number(projectId)).queryKey,
  );

  const { reset, files, addPendingFile, pendingFiles, initializeFiles } =
    useFileStore();

  useEffect(() => {
    return () => {
      reset();
    };
  }, [reset]);

  useEffect(() => {
    initializeFiles(getDocumentSubmissions());
  }, [submissionItem, getDocumentSubmissions, initializeFiles]);

  const handleOnDrop = (acceptedFiles: File[], folder: string) => {
    acceptedFiles.forEach((file) => {
      addPendingFile(file, folder);
    });
  };

  const projectName = useMemo(
    () => camelCase(accountProject?.project.name ?? ""),
    [accountProject],
  );

  if (!submissionItemId) {
    notify.error("Failed to load submission item");
    return <Navigate to="/error" />;
  }

  if (!accountProject) {
    notify.error("Failed to load project");
    return null;
  }

  return (
    <Grid container spacing={2}>
      <Grid size={12}>
        <BarBlueTitle title={title} bold={false} />
      </Grid>
      {sections.map((section) => {
        const sectionDocuments = files?.filter(
          (submission) =>
            submission.submitted_document?.folder === section.destination.value,
        );
        const pendingSectionDocuments = pendingFiles.filter(
          (document) => document.folder === section.destination.value,
        );

        const isGeoSpatialSection =
          section.isGeoSpatial ?? section.name === "geospatial";
        let sectionMaxSize: number | undefined;
        let sectionMaxSizeMb = DEFAULT_MAX_FILE_SIZE_MB;
        if (section.maxFileSizeMb) {
          sectionMaxSizeMb = section.maxFileSizeMb;
          sectionMaxSize = section.maxFileSizeMb * 1024 * 1024;
        } else if (isGeoSpatialSection) {
          sectionMaxSizeMb = GEO_MAX_FILE_SIZE_MB;
          sectionMaxSize = GEO_MAX_FILE_SIZE_BYTES;
        }
        const sectionFileTypes = section.acceptedFileTypes?.length
          ? section.acceptedFileTypes
          : DEFAULT_ACCEPTED_FILE_TYPES;

        return (
          <Grid key={section.name} size={12}>
            <UploadSectionView
              heading={section.heading ?? `Upload ${section.label}`}
              description={section.description}
              fallbackHelperText={
                section.showDefaultHelperText === false ? null : (
                  <>
                    <Typography
                      variant="body2"
                      sx={{
                        color: BCDesignTokens.themeGray80,
                      }}
                    >
                      {section.acceptedFileTypesCriteria ||
                        "Must be unlocked PDF document (i.e., not password protected)."}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        color: BCDesignTokens.themeGray80,
                      }}
                    >
                      Any proposed changes must be in tracked changes.
                    </Typography>
                  </>
                )
              }
              headerAction={
                onRequestUpdate && itemTypeId && itemTypeName ? (
                  <Link
                    component="button"
                    onClick={() => onRequestUpdate(itemTypeId, itemTypeName)}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 0.5,
                      color: BCDesignTokens.themeBlue90,
                      textDecoration: "underline",
                      cursor: "pointer",
                      fontSize: "14px",
                    }}
                  >
                    <RefreshIcon sx={{ fontSize: "16px" }} />
                    Request Update
                  </Link>
                ) : undefined
              }
              headingRowSx={{ mt: BCDesignTokens.layoutMarginMedium }}
              acceptedFileTypes={sectionFileTypes}
              maxFileSizeMb={sectionMaxSizeMb}
            >
              <ControlledFileUpload
                name={section.name}
                height={"13.125rem"}
                onDrop={(acceptedFiles) =>
                  handleOnDrop(acceptedFiles, section.destination.value)
                }
                maxFiles={section.maxFiles}
                maxFilesErrorMessage={section.maxFilesErrorMessage}
                maxSize={sectionMaxSize}
                multiple={!isGeoSpatialSection}
                accept={buildAccept(sectionFileTypes)}
              />
            </UploadSectionView>

            <Box sx={{
              my: BCDesignTokens.layoutMarginLarge
            }}>
              <DocumentTable
                header={section.tableHeader ?? defaultTableHeader(section.label)}
                documents={sectionDocuments}
                pendingDocuments={pendingSectionDocuments}
                folder={getSubmissionFolderName({
                  projectName: projectName,
                  sectionName: section.destination.value,
                })}
                isGeoSpatial={isGeoSpatialSection}
                formFieldName={section.name}
                onDocumentClick={section.onDocumentClick}
                onUploadComplete={section.onUploadComplete}
                destination={section.destination}
              />
            </Box>
          </Grid>
        );
      })}
    </Grid>
  );
};
