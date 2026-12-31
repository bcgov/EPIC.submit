import { useMemo, useState } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { Box, Button, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { SubmissionFormContainer } from "@/components/App/SubmissionItem/SubmissionFormContainer";
import DocumentsTable from "@/components/App/SubmissionItem/DocumentsTable";
import { UnfinishedUploadsCheck } from "@/components/Shared/UnfinishedUploadsCheck";
import {
  buildUploadSections,
  hasUploadSections,
} from "@/components/App/DocumentUpload/configuredUpload";
import { SubmissionItem } from "@/models/SubmissionItem";
import { UploadConfig } from "@/models/PackageTypeAdmin";
import { UploadIntro } from "@/components/App/DocumentUpload/UploadIntro";
import { defaultTableHeader } from "@/components/App/Configurations/PackageTypes/uploadConfigUtils";
import { UploadNotConfigured } from "./UploadNotConfigured";

type ConfiguredUploadUpdateFormProps = Readonly<{
  submissionItem: SubmissionItem;
}>;

/** Update-mode view of an upload item type, rendered from the saved upload configuration. */
export const ConfiguredUploadUpdateForm = ({
  submissionItem,
}: ConfiguredUploadUpdateFormProps) => {
  const config = submissionItem.type.upload_config;
  if (!hasUploadSections(config)) {
    return <UploadNotConfigured />;
  }
  return <ConfiguredUploadUpdateBody config={config} />;
};

const ConfiguredUploadUpdateBody = ({ config }: { config: UploadConfig }) => {
  const navigate = useNavigate();
  const { projectId, submissionPackageId } = useParams({
    from: "/proponent/_proponentLayout/projects/$projectId/_projectLayout/submission-packages/$submissionPackageId/_submissionLayout/submissions/$submissionId",
  });
  const [isPendingUpload, setIsPendingUpload] = useState(false);
  const sections = useMemo(() => buildUploadSections(config), [config]);

  const handleSaveAndExit = () => {
    navigate({
      to: `/proponent/projects/${projectId}/submission-packages/${submissionPackageId}`,
    });
  };

  return (
    <SubmissionFormContainer>
      <Box
        sx={{
          width: "100%",
          display: "flex",
          flexDirection: "column",
          gap: 4,
        }}
      >
        <UploadIntro intro={config.intro} />
        {sections.map((section) => (
          <Box key={section.name}>
            <Typography
              variant="h6"
              sx={{
                fontWeight: 700,
                mb: 2,
                color: BCDesignTokens.typographyColorPrimary,
              }}
            >
              {section.heading ?? section.label}
            </Typography>
            <DocumentsTable
              destination={section.destination}
              setIsPendingUpload={setIsPendingUpload}
              header={section.tableHeader ?? defaultTableHeader(section.label)}
              acceptedFileTypes={section.acceptedFileTypes}
              maxFileSizeMb={section.maxFileSizeMb}
            />
          </Box>
        ))}
      </Box>
      <UnfinishedUploadsCheck customCondition={isPendingUpload}>
        <Button
          sx={{
            mt: "3em",
            width: "fit-content",
          }}
          onClick={handleSaveAndExit}
        >
          Save & Exit
        </Button>
      </UnfinishedUploadsCheck>
    </SubmissionFormContainer>
  );
};
