import { Link, useNavigate } from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { SubmitLink } from "@/components/Shared/Text/SubmitLink";
import { REPORTS_TABLE_MIN_WIDTH_PX } from "./reportsColumns";
import {
  Box,
  TableContainer,
  Table,
  TableBody,
  Typography,
} from "@mui/material";
import {
  StyledProjectTableCell,
  StyledProjectTableRow,
} from "../ProjectTable/StyledComponents";
import { separatedRowsTableSx } from "@/components/Shared/Table/separatedRowsTableSx";
import { SubmissionPackage } from "@/models/Package";
import { SubmissionStatusChip } from "@/components/App/SubmissionStatusChip";
import { ReportsColGroup } from "./ReportsColGroup";
import { ReportsAudience } from "./reportStatus";

const otherReportsRoute = (audience: ReportsAudience) =>
  audience === "staff"
    ? "/staff/projects/$projectId/other-reports"
    : "/proponent/projects/$projectId/other-reports";

type Props = { projectId: number; audience: ReportsAudience };
const title = "Other Reports & Recurring Submissions";

function OtherReportsLink({ projectId, audience }: Props) {
  return (
    <Link
      to={otherReportsRoute(audience)}
      params={{ projectId: String(projectId) }}
      style={{
        color: BCDesignTokens.typographyColorLink,
        textDecoration: "underline",
      }}
    >
      {title}
    </Link>
  );
}

export function OtherReportsIntro({
  projectId,
  audience,
}: {
  projectId?: number;
  audience: ReportsAudience;
}) {
  const link = projectId ? (
    <OtherReportsLink projectId={projectId} audience={audience} />
  ) : (
    title
  );
  if (audience === "staff") {
    return (
      <Typography variant="body2">
        Reports not listed can be submitted through {link}.
      </Typography>
    );
  }
  return (
    <>
      <Typography variant="body2" sx={{ mb: 1 }}>
        Select a submission name below to open its submission package and submit
        your documents.
      </Typography>
      <Typography variant="body2">
        You are responsible for making sure every report and recurring
        submission your certificate requires is submitted on time. If a report
        is not listed below, submit it through {link}.
      </Typography>
    </>
  );
}

export function OtherReportsRow({
  pkg,
  projectId,
  audience,
}: Props & { pkg?: SubmissionPackage }) {
  const navigate = useNavigate();
  const latest = pkg?.other_reports_summary;
  return (
    <TableContainer component={Box} sx={{ overflowX: "auto" }}>
      <Table
        sx={{
          ...separatedRowsTableSx,
          tableLayout: "fixed",
          minWidth: REPORTS_TABLE_MIN_WIDTH_PX,
        }}
        aria-label={title}
      >
        <ReportsColGroup />
        <TableBody>
          <StyledProjectTableRow>
            <StyledProjectTableCell />
            <StyledProjectTableCell>
              <SubmitLink
                component="button"
                type="button"
                sx={{
                  display: "flex",
                  textAlign: "left",
                  alignItems: "center",
                  color: BCDesignTokens.themeBlue90,
                  textDecoration: "none",
                  width: "fit-content",
                }}
                onClick={() =>
                  navigate({
                    to: otherReportsRoute(audience),
                    params: { projectId: String(projectId) },
                  })
                }
              >
                <Typography
                  component="span"
                  sx={{
                    fontSize: "1rem",
                    fontWeight: "bold",
                    color: "inherit",
                  }}
                >
                  {title}
                </Typography>
              </SubmitLink>
            </StyledProjectTableCell>
            <StyledProjectTableCell>
              {latest && (
                <Typography
                  sx={{ fontSize: "14px", color: BCDesignTokens.themeGray80 }}
                >
                  Latest Submission:
                </Typography>
              )}
            </StyledProjectTableCell>
            <StyledProjectTableCell>
              {latest && (
                <Typography
                  sx={{
                    fontSize: "14px",
                    lineHeight: "1.2rem",
                    whiteSpace: "normal",
                    wordBreak: "break-word",
                  }}
                >
                  {latest.report_name}
                </Typography>
              )}
            </StyledProjectTableCell>
            <StyledProjectTableCell>
              {latest && (
                <Typography sx={{ fontSize: "14px" }}>
                  {latest.submitted_on}
                </Typography>
              )}
            </StyledProjectTableCell>
            <StyledProjectTableCell align="right">
              {latest && (
                <SubmissionStatusChip
                  showIcon
                  status={
                    audience === "staff" && latest.needs_verification
                      ? "NEW_SUBMISSION"
                      : latest.status
                  }
                />
              )}
            </StyledProjectTableCell>
          </StyledProjectTableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
}
