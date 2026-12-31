import { useMemo } from "react";
import { Navigate, useParams } from "@tanstack/react-router";
import {
  Box,
  Grid,
  Link,
  Table,
  TableBody,
  Typography,
} from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import { BCDesignTokens } from "epic.theme";
import { useGetAccountProjectForStaff } from "@/hooks/api/useProjects";
import { SubmissionFormContainer } from "@/components/App/SubmissionItem/SubmissionFormContainer";
import { SectionUpdateRequestPanel } from "@/components/App/SubmissionItem/SectionUpdateRequestPanel";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import ItemsTableHead from "@/components/App/Submission/ItemsTable/ItemsTableHead";
import DocumentSubRow from "@/components/App/Submission/ItemsTable/DocumentSubRow";
import {
  DEFAULT_CONFIGURED_UPLOAD_TITLE,
  buildUploadSections,
  hasUploadSections,
} from "@/components/App/DocumentUpload/configuredUpload";
import { SUBMISSION_TYPE } from "@/models/Submission";
import { canRequestUpdate } from "@/models/Package";
import { SubmissionItem } from "@/models/SubmissionItem";
import { UploadConfig } from "@/models/PackageTypeAdmin";
import { UploadIntro } from "@/components/App/DocumentUpload/UploadIntro";
import { isBlankRichText } from "@/components/App/DocumentUpload/introHtml";
import { UploadNotConfigured } from "./UploadNotConfigured";
import { useSectionUpdateRequests } from "./useSectionUpdateRequests";

type ConfiguredUploadStaffViewProps = Readonly<{
  submissionItem: SubmissionItem;
}>;

/** Read-only staff view of an upload item type: the uploaded documents and a Request Update flag. */
export const ConfiguredUploadStaffView = ({
  submissionItem,
}: ConfiguredUploadStaffViewProps) => {
  const config = submissionItem.type.upload_config;
  if (!hasUploadSections(config)) {
    return <UploadNotConfigured />;
  }
  return (
    <ConfiguredUploadStaffBody submissionItem={submissionItem} config={config} />
  );
};

const ConfiguredUploadStaffBody = ({
  submissionItem,
  config,
}: ConfiguredUploadStaffViewProps & { config: UploadConfig }) => {
  const { projectId: accountProjectIdParam, submissionPackageId } = useParams({
    from: "/staff/_staffLayout/projects/$projectId/_projectLayout/submission-packages/$submissionPackageId/_submissionLayout/submissions/$submissionId",
  });
  const accountProjectId = Number(accountProjectIdParam);

  const { data: accountProject } = useGetAccountProjectForStaff({
    accountProjectId,
  });

  const {
    submissionPackage,
    pendingRequests,
    sentRequests,
    isCreatingRequest,
    handleFlagSection,
    handleRemoveFlag,
    handleUpdateNote,
    handleSendRequests,
  } = useSectionUpdateRequests({
    submissionItem,
    packageId: Number(submissionPackageId),
    accountProjectId,
  });

  const sections = useMemo(() => buildUploadSections(config), [config]);
  const documents = useMemo(
    () =>
      submissionItem.submissions.filter(
        (submission) => submission.type === SUBMISSION_TYPE.DOCUMENT,
      ),
    [submissionItem.submissions],
  );

  if (!accountProject) return <Navigate to="/error" />;
  if (!submissionPackage) return <Navigate to="/error" />;

  return (
    <SubmissionFormContainer>
      <Grid container spacing={BCDesignTokens.layoutMarginMedium}>
        {!isBlankRichText(config.intro) && (
          <Grid size={12}>
            <UploadIntro intro={config.intro} />
          </Grid>
        )}
        <Grid size={12}>
          <BarBlueTitle
            title={config.title?.trim() || DEFAULT_CONFIGURED_UPLOAD_TITLE}
            bold={false}
          />
        </Grid>
        {sections.map((section) => {
          const sectionDocuments = documents.filter(
            (submission) =>
              submission.submitted_document?.folder ===
              section.destination.value,
          );
          return (
            <Grid key={section.name} size={12}>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  mt: BCDesignTokens.layoutMarginMedium,
                }}
              >
                <Typography
                  variant="body1"
                  color={BCDesignTokens.typographyColorPrimary}
                  sx={{ fontWeight: 700 }}
                >
                  {section.heading ?? section.label}
                </Typography>
                {canRequestUpdate(submissionPackage) && (
                  <Link
                    component="button"
                    onClick={() =>
                      handleFlagSection(
                        submissionItem.type_id,
                        submissionItem.type.name,
                      )
                    }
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
                )}
              </Box>
              {section.tableHeader && (
                <Typography variant="body2" sx={{ fontWeight: 700, my: 1 }}>
                  {section.tableHeader}
                </Typography>
              )}
              <Table sx={{ tableLayout: "fixed" }}>
                <ItemsTableHead />
                <TableBody>
                  {sectionDocuments.map((documentSubmission) => (
                    <DocumentSubRow
                      key={documentSubmission.id}
                      documentSubmission={documentSubmission}
                    />
                  ))}
                </TableBody>
              </Table>
              {sectionDocuments.length === 0 && (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  No documents uploaded.
                </Typography>
              )}
            </Grid>
          );
        })}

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
