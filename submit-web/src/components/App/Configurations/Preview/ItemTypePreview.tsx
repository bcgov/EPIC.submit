import { Box, Button, Grid, Table, TableBody, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { FormProvider, useForm } from "react-hook-form";
import { BCDesignTokens } from "epic.theme";
import {
  DocumentHeadTableRow,
  DocumentTableCell,
  PackageTableRow,
  StyledHeadTableCell,
} from "@/components/App/DocumentUpload/DocumentTableRow";
import { UploadIntro } from "@/components/App/DocumentUpload/UploadIntro";
import { UploadSectionView } from "@/components/App/DocumentUpload/UploadSectionView";
import { isBlankRichText } from "@/components/App/DocumentUpload/introHtml";
import { buildAccept } from "@/components/App/DocumentUpload/uploadAccept";
import { SubmissionTitle } from "@/components/App/Submission/SubmissionTitle";
import { ControlledFileUpload } from "@/components/Shared/ControlledFormFields/ControlledFileUpload";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { SubmitTableHeadCell } from "@/components/Shared/Table/common";
import BarTitle, { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { UploadConfig, UploadSection } from "@/models/PackageTypeAdmin";
import { DEFAULT_ACCEPTED_FILE_TYPES, DEFAULT_MAX_FILE_SIZE_MB } from "@/utils/constants";
import { getSubmissionItemLabel } from "@/utils";
import { defaultTableHeader, resolveFolder } from "../PackageTypes/uploadConfigUtils";
import {
  SAMPLE_PHASE_NAME,
  SAMPLE_PROJECT_NAME,
  SAMPLE_PROPONENT_NAME,
  SAMPLE_UPLOADER,
  buildSamplePackage,
} from "./previewSample";

const DEFAULT_TITLE = "Document(s) Upload";
const SAMPLE_PACKAGE_TITLE = "Sample Package";

type ItemTypePreviewProps = Readonly<{
  /** Item type name, shown as the section name. */
  name: string;
  /** The upload layout to preview, including unsaved edits. */
  config: UploadConfig;
}>;

/** The uploaded files table of a section, with one sample file. */
const SampleDocumentTable = ({ header, fileName }: { header: string; fileName: string }) => (
  <TableContainer component={Box} sx={{ height: "100%", overflow: "visible" }}>
    <Table sx={{ tableLayout: "fixed", "& > tbody > tr > td:first-of-type": { pl: "12px !important" } }}>
      <TableHead sx={{ ".MuiTableCell-root": { p: BCDesignTokens.layoutPaddingXsmall } }}>
        <TableRow>
          <SubmitTableHeadCell colSpan={2}>Document</SubmitTableHeadCell>
          <SubmitTableHeadCell align="left">Uploaded by</SubmitTableHeadCell>
          <SubmitTableHeadCell align="right">Actions</SubmitTableHeadCell>
        </TableRow>
      </TableHead>
      <TableBody>
        <DocumentHeadTableRow>
          <StyledHeadTableCell colSpan={4}>
            <Typography
              variant="body1"
              sx={{ color: "inherit", fontSize: "1rem", fontWeight: BCDesignTokens.typographyFontWeightsBold, mx: 0.5 }}
            >
              {header}
            </Typography>
          </StyledHeadTableCell>
        </DocumentHeadTableRow>
        <PackageTableRow>
          <DocumentTableCell colSpan={2}>
            <Typography variant="body1" component="div" sx={{ mx: 0.5 }}>
              {fileName}
            </Typography>
          </DocumentTableCell>
          <DocumentTableCell align="left">{SAMPLE_UPLOADER}</DocumentTableCell>
          <DocumentTableCell align="right">
            <Button variant="text" sx={{ color: BCDesignTokens.typographyColorLink }}>
              Remove
            </Button>
          </DocumentTableCell>
        </PackageTableRow>
      </TableBody>
    </Table>
  </TableContainer>
);

/** One upload section as proponents and holders see it: heading, help, dropzone, caption and files. */
const SectionPreview = ({ section, index }: { section: UploadSection; index: number }) => {
  const fileTypes = section.accepted_file_types?.length ? section.accepted_file_types : DEFAULT_ACCEPTED_FILE_TYPES;
  const label = section.label || "…";
  return (
    <Grid size={12}>
      <UploadSectionView
        heading={label}
        description={section.description?.trim() || undefined}
        fallbackHelperText={
          <>
            <Typography variant="body2" sx={{ color: BCDesignTokens.typographyColorPlaceholder }}>
              Must be unlocked PDF document (i.e., not password protected).
            </Typography>
            <Typography variant="body2" sx={{ color: BCDesignTokens.typographyColorPlaceholder }}>
              Any proposed changes must be in tracked changes.
            </Typography>
          </>
        }
        headingRowSx={{ mt: BCDesignTokens.layoutMarginMedium }}
        acceptedFileTypes={fileTypes}
        maxFileSizeMb={section.max_file_size_mb ?? DEFAULT_MAX_FILE_SIZE_MB}
      >
        <ControlledFileUpload
          name={`section_${index}_${resolveFolder(section)}`}
          height={"13.125rem"}
          onDrop={() => undefined}
          maxFiles={section.max_files}
          maxFilesErrorMessage={section.max_files_message}
          accept={buildAccept(fileTypes)}
        />
      </UploadSectionView>
      <Box sx={{ my: BCDesignTokens.layoutMarginLarge }}>
        <SampleDocumentTable
          header={section.table_header?.trim() || defaultTableHeader(label)}
          fileName={`${defaultTableHeader(label)}.pdf`}
        />
      </Box>
    </Grid>
  );
};

/** The proponent upload page of a document upload item type, built from its upload layout. */
export const ItemTypePreview = ({ name, config }: ItemTypePreviewProps) => {
  // The dropzones are form fields, so they need a form; it is never submitted.
  const methods = useForm();
  const samplePackage = buildSamplePackage({
    typeName: SAMPLE_PACKAGE_TITLE,
    title: SAMPLE_PACKAGE_TITLE,
    phaseName: SAMPLE_PHASE_NAME,
  });
  return (
    <ContentBox mainLabel={SAMPLE_PROJECT_NAME} topLabel={SAMPLE_PROPONENT_NAME} bottomLabel="EAC # --">
      <Box
        sx={{
          borderRadius: "4px",
          p: BCDesignTokens.layoutPaddingMedium,
          border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
        }}
      >
        <SubmissionTitle sx={{ pb: BCDesignTokens.layoutPaddingSmall }} submissionPackage={samplePackage} />
        <Box
          sx={{
            pt: BCDesignTokens.layoutPaddingSmall,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            borderRadius: "4px",
            border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
            gap: BCDesignTokens.layoutPaddingLarge,
          }}
        >
          <Box sx={{ px: "16px" }}>
            <BarTitle title={getSubmissionItemLabel(name) || name} />
          </Box>
          <FormProvider {...methods}>
            <Grid
              container
              spacing={BCDesignTokens.layoutMarginMedium}
              sx={{ padding: "16px", alignSelf: "stretch", flexDirection: "column" }}
            >
              {!isBlankRichText(config.intro) && (
                <Grid size={12}>
                  <UploadIntro intro={config.intro} />
                </Grid>
              )}
              <Grid size={12}>
                <Grid container spacing={2}>
                  <Grid size={12}>
                    <BarBlueTitle title={config.title?.trim() || DEFAULT_TITLE} bold={false} />
                  </Grid>
                  {config.sections.map((section, index) => (
                    <SectionPreview key={`${resolveFolder(section)}-${index}`} section={section} index={index} />
                  ))}
                </Grid>
              </Grid>
              <Grid size={12} sx={{ display: "flex", gap: 1 }}>
                <Button color="secondary" sx={{ textDecoration: "underline" }}>
                  Cancel
                </Button>
                <Button variant="contained">Submit to EAO</Button>
              </Grid>
            </Grid>
          </FormProvider>
        </Box>
      </Box>
    </ContentBox>
  );
};
