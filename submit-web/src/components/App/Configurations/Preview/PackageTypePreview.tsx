import { Fragment } from "react";
import {
  Box,
  Button,
  ButtonGroup,
  Grid,
  Link as MuiLink,
  Stack,
  Table,
  TableBody,
  TableContainer,
  Typography,
} from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import RefreshIcon from "@mui/icons-material/Refresh";
import { BCDesignTokens } from "epic.theme";
import { PackageStatusChipStack } from "@/components/App/PackageStatusChip/PackageStatusChipStack";
import EmptyRow from "@/components/App/Projects/ProjectTable/EmptyRow";
import ItemsTableHead from "@/components/App/Submission/ItemsTable/ItemsTableHead";
import { SubmissionTitle } from "@/components/App/Submission/SubmissionTitle";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import {
  SubmitPrimaryRowTableCell,
  SubmitTableCell,
  SubmitTablePrimaryRow,
  SubmitTableRow,
} from "@/components/Shared/Table/common";
import BarTitle from "@/components/Shared/Text/BarTitle";
import { SubmissionPackageApprovalType, SubmissionPackageType, isNamedSubmissionType } from "@/models/Package";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { getSubmissionItemLabel } from "@/utils";
import {
  SAMPLE_PROJECT_NAME,
  SAMPLE_PROPONENT_NAME,
  SAMPLE_UPLOADER,
  SAMPLE_VERSION,
  SamplePackageInput,
  buildSamplePackage,
  isManagementPlanType,
  sampleDocumentNames,
} from "./previewSample";

export type PreviewItem = Readonly<{ itemType: AdminItemType; isRequired: boolean }>;

type PackageTypePreviewProps = Readonly<
  SamplePackageInput & {
    /** The item types of the package, in display order. */
    items: PreviewItem[];
  }
>;

const linkSx = {
  display: "flex",
  alignItems: "center",
  gap: "4px",
  color: BCDesignTokens.typographyColorLink,
  fontSize: "14px",
  textDecoration: "none",
  textAlign: "left",
};

/** The review buttons EAO staff see, which depend on the approval type. */
const ReviewButtons = ({ approvalType, typeName }: { approvalType?: string | null; typeName: string }) => {
  if (!approvalType) return null;
  const acknowledge = (
    <Button variant="outlined" color="primary" disabled>
      {isNamedSubmissionType({ name: typeName as SubmissionPackageType, approval_type: approvalType as SubmissionPackageApprovalType }) ? (
        <>
          Acknowledge Submission Receipt <i>(optional)</i>
        </>
      ) : (
        "Acknowledge Submission Receipt"
      )}
    </Button>
  );
  if (approvalType !== SubmissionPackageApprovalType.C) return acknowledge;
  return (
    <>
      {acknowledge}
      <Button variant="outlined" color="error" disabled>
        Not Approved
      </Button>
      <Button variant="outlined" color="primary" disabled>
        Approve Submission
      </Button>
    </>
  );
};

/** One sample document under an item, as EAO staff see it before they verify it. */
const DocumentPreviewRow = ({ name, canVerify }: { name: string; canVerify: boolean }) => (
  <SubmitTableRow>
    <SubmitTableCell width={"45%"}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mx: 0.5, overflow: "hidden" }}>
        <Typography
          variant="body1"
          component="div"
          sx={{ color: BCDesignTokens.typographyColorLink, overflow: "clip", textOverflow: "ellipsis" }}
        >
          {name}
        </Typography>
      </Box>
    </SubmitTableCell>
    <SubmitTableCell align="left" width={"10%"}>
      {SAMPLE_UPLOADER}
    </SubmitTableCell>
    <SubmitTableCell align="right" width={"10%"}>
      {SAMPLE_VERSION}
      <span style={{ marginRight: "24px" }} />
    </SubmitTableCell>
    <SubmitTableCell align="left" width={"18%"} />
    <SubmitTableCell align="right" width={"17%"}>
      {canVerify && (
        <ButtonGroup variant="outlined" size="small" aria-label={`Verify ${name}`}>
          <Button startIcon={<CheckIcon fontSize="small" />}>Verify</Button>
          <Button aria-label="More actions" sx={{ px: 0.5, minWidth: "auto" }}>
            <ExpandMoreIcon fontSize="small" />
          </Button>
        </ButtonGroup>
      )}
    </SubmitTableCell>
  </SubmitTableRow>
);

/** One item of the package with its sample documents, as on the EAO staff package page. */
const ItemPreviewRows = ({ itemType, isRequired, canVerify }: PreviewItem & { canVerify: boolean }) => {
  const name = getSubmissionItemLabel(itemType.name);
  const isUpload = itemType.submission_method === "DOCUMENT_UPLOAD";
  return (
    <>
      <SubmitTablePrimaryRow>
        <SubmitPrimaryRowTableCell width={"50%"}>
          <Typography
            variant="h6"
            sx={{ color: "inherit", fontWeight: BCDesignTokens.typographyFontWeightsBold, mx: 0.5, fontSize: "1rem", lineHeight: "1.688rem" }}
          >
            {name}
            {!isRequired && (
              <Typography
                component="span"
                sx={{
                  fontStyle: "italic",
                  color: BCDesignTokens.typographyColorDisabled,
                  fontWeight: 400,
                  fontSize: "inherit",
                }}
              >
                {" "}(optional)
              </Typography>
            )}
          </Typography>
        </SubmitPrimaryRowTableCell>
        <SubmitPrimaryRowTableCell align="left" width={"10%"} />
        <SubmitPrimaryRowTableCell align="right" width={"10%"} />
        <SubmitPrimaryRowTableCell align="center" width={"20%"} />
        <SubmitPrimaryRowTableCell align="left" width={"10%"}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, alignItems: "flex-end" }}>
            {isUpload ? (
              <MuiLink component="button" type="button" sx={linkSx}>
                <RefreshIcon sx={{ fontSize: "16px", color: BCDesignTokens.typographyColorLink }} />
                Request Update
              </MuiLink>
            ) : (
              <Typography variant="body2" sx={{ color: BCDesignTokens.typographyColorLink }}>
                View
              </Typography>
            )}
          </Box>
        </SubmitPrimaryRowTableCell>
      </SubmitTablePrimaryRow>
      {isUpload &&
        sampleDocumentNames(itemType).map((documentName, index) => (
          <DocumentPreviewRow key={`${documentName}-${index}`} name={documentName} canVerify={canVerify} />
        ))}
      <EmptyRow colSpan={5} />
    </>
  );
};

/**
 * The update requests panel with nothing flagged. The live panel is hidden until a request exists;
 * the preview shows its empty state so staff can see where requests appear.
 */
const UpdateRequestsPreview = () => (
  <Box
    sx={{
      mt: 3,
      width: "100%",
      border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
      borderRadius: "4px",
    }}
  >
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        borderRadius: "4px",
        backgroundColor: BCDesignTokens.themeGray10,
        px: "20px",
        py: 1,
      }}
    >
      <RefreshIcon sx={{ color: BCDesignTokens.themeGray70, fontSize: "16px" }} />
      <Typography
        variant="h6"
        sx={{
          color: BCDesignTokens.typographyColorPrimary,
          fontWeight: BCDesignTokens.typographyFontWeightsBold,
          fontSize: "18px",
          lineHeight: "30.6px",
        }}
      >
        Update Requests
      </Typography>
    </Box>
    <Box
      sx={{
        p: 2.5,
        textAlign: "center",
        borderTop: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
        backgroundColor: BCDesignTokens.surfaceColorBackgroundWhite,
      }}
    >
      <Typography variant="body2" sx={{ color: BCDesignTokens.themeGray80, fontSize: "14px" }}>
        No sections have been flagged for update.
      </Typography>
    </Box>
  </Box>
);

/** The info box of a package that has not been submitted yet. */
const InfoBoxPreview = ({ managementPlan }: { managementPlan: boolean }) => {
  const field = (label: string) => (
    <Stack direction={"row"} spacing={managementPlan ? 2 : 1}>
      <Typography color={BCDesignTokens.themeGray70}>{label}</Typography>
      <Typography sx={{ color: "inherit" }}>-</Typography>
    </Stack>
  );
  return (
    <Grid
      container
      sx={{
        borderRadius: "4px",
        border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
        p: "16px",
        width: "100%",
        boxSizing: "border-box",
        justifyContent: "space-between",
      }}
    >
      {managementPlan ? (
        <Grid container size={{ xs: 12, md: 6 }}>
          <Grid size={12}>{field("Condition:")}</Grid>
          <Grid size={12}>{field("Supporting Condition(s):")}</Grid>
        </Grid>
      ) : (
        <Stack sx={{ gap: 2, display: "flex", flexDirection: "row" }}>
          {field("Submitted on:")}
          {field("Submitted by:")}
        </Stack>
      )}
      <Grid container size={12} sx={{ mt: "16px" }}>
        <Box
          sx={{
            width: "100%",
            height: "40px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: 2,
            borderRadius: "4px",
            border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
            background: BCDesignTokens.themeGray10,
          }}
        >
          <Typography component="span" sx={{ fontWeight: "bold" }}>
            Submission History
          </Typography>
          <Typography component="span" sx={{ fontSize: "14px", color: BCDesignTokens.themeBlue90 }}>
            View
          </Typography>
        </Box>
      </Grid>
    </Grid>
  );
};

/** The EAO staff package page for a new package of this package type, with sample documents. */
export const PackageTypePreview = ({ items, ...input }: PackageTypePreviewProps) => {
  const samplePackage = buildSamplePackage(input);
  const canVerify = Boolean(input.approvalType);
  return (
    <ContentBox mainLabel={SAMPLE_PROJECT_NAME} topLabel={SAMPLE_PROPONENT_NAME} bottomLabel="EAC # --">
      <Box
        sx={{
          padding: BCDesignTokens.layoutPaddingMedium,
          display: "flex",
          flexDirection: "column",
          borderRadius: "4px",
          border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
          gap: BCDesignTokens.layoutPaddingSmall,
        }}
      >
        <SubmissionTitle sx={{ pb: BCDesignTokens.layoutPaddingSmall }} submissionPackage={samplePackage} />
        <Box
          sx={{
            pt: BCDesignTokens.layoutPaddingSmall,
            pb: BCDesignTokens.layoutPaddingMedium,
            px: BCDesignTokens.layoutPaddingMedium,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            borderRadius: "4px",
            border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
          }}
        >
          <Box
            sx={{
              width: "100%",
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              mb: BCDesignTokens.layoutMarginXlarge,
            }}
          >
            <BarTitle title={samplePackage.name} />
            <Box sx={{ flexDirection: "row", display: "flex" }}>
              <Typography
                color={BCDesignTokens.themeGray70}
                sx={{ fontWeight: 900, mr: BCDesignTokens.layoutMarginMedium }}
              >
                Status:
              </Typography>
              <PackageStatusChipStack submissionPackage={samplePackage} />
            </Box>
          </Box>
          <InfoBoxPreview managementPlan={isManagementPlanType(input.typeName)} />
          <Box sx={{ mb: BCDesignTokens.layoutMarginXlarge, pt: BCDesignTokens.layoutPaddingXsmall, width: "100%" }}>
            <TableContainer component={Box} sx={{ height: "100%", overflow: "visible", mt: 2.25, mb: 1 }}>
              <Table
                sx={{
                  tableLayout: "fixed",
                  "& > tbody > tr > td:first-of-type": { paddingLeft: "12px !important" },
                  "& > tbody > tr > td:last-of-type": { paddingRight: "16px !important" },
                }}
              >
                <ItemsTableHead approvalType={samplePackage.type.approval_type} />
                <TableBody>
                  {items.map((item) => (
                    <Fragment key={item.itemType.id}>
                      <ItemPreviewRows {...item} canVerify={canVerify} />
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            {items.length === 0 && (
              <Typography variant="body2" sx={{ fontStyle: "italic", mt: 1 }}>
                Add item types to see them here.
              </Typography>
            )}
          </Box>
          <Box sx={{ mb: BCDesignTokens.layoutMarginLarge, width: "100%" }}>
            <UpdateRequestsPreview />
          </Box>
          <Box sx={{ display: "flex", justifyContent: "flex-end", width: "100%", gap: 2, mt: 4 }}>
            <Button variant="contained" color="primary" sx={{ ml: "auto" }}>
              Save & Exit
            </Button>
            <ReviewButtons approvalType={input.approvalType} typeName={input.typeName} />
          </Box>
        </Box>
      </Box>
    </ContentBox>
  );
};
