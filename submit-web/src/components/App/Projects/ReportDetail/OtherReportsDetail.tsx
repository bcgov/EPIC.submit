import { SubmissionStatusChip } from "@/components/App/SubmissionStatusChip";
import {
  Box,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { separatedRowsTableSx } from "@/components/Shared/Table/separatedRowsTableSx";
import { ConditionBadge } from "@/components/Shared/ConditionBadge";
import {
  SubmitTableRow,
  SubmitTableCell,
  SubmitTableHeadCell,
} from "@/components/Shared/Table/common";
import { SubmissionPackage } from "@/models/Package";
import { StatusChip } from "@/components/Shared/StatusChip";
import { FrequencyBadge } from "../ReportsRecurring/FrequencyBadge";
import PermissionsGate from "@/components/Shared/PermissionGate";
import { EAO_REPORT_UPLOAD_SCOPES } from "@/components/Shared/PermissionGate/utils";
import { MoveReportButton } from "./MoveReportButton";
import { DocumentNameCell, StaffActionsCell } from "./ReportSubmissionsTable";
import {
  getReportDocumentSubmissions,
  isEaoUploaded,
  getDocumentStatusLabel,
  getDocumentStatusTheme,
} from "./reportSubmissions";

export function OtherReportsDetail({
  reportPackage,
  staff,
  destinations = [],
}: {
  reportPackage?: SubmissionPackage | null;
  staff: boolean;
  destinations?: SubmissionPackage[];
}) {
  const groups = reportPackage?.report_groups ?? [];
  const documents = getReportDocumentSubmissions(reportPackage ?? undefined);
  const filesByFiling = new Map<number, typeof documents>();
  for (const doc of documents) {
    if (doc.report_group_id == null) continue;
    const files = filesByFiling.get(doc.report_group_id);
    if (files) files.push(doc);
    else filesByFiling.set(doc.report_group_id, [doc]);
  }
  const columns = [
    "Cond #",
    "Document Name",
    "Submitted By",
    "Date Submitted",
    "Status",
  ];
  if (staff) columns.push("Actions");
  // Let Document Name take the remaining space in every filing.
  const widths = staff
    ? ["88px", "auto", "15%", "10%", "15%", "15%"]
    : ["88px", "auto", "20%", "10%", "15%"];
  return (
    <>
      <Typography
        sx={{
          border: 1,
          borderColor: BCDesignTokens.surfaceColorBorderDefault,
          borderRadius: BCDesignTokens.layoutBorderRadiusMedium,
          p: 2,
        }}
      >
        Upload any report, notification or other recurring submission that is
        not listed in Reports &amp; Recurring Submissions.
      </Typography>
      <TableContainer sx={{ minWidth: 0 }}>
        {(groups.length ? groups : [null]).map((group, index) => {
          const files = group ? (filesByFiling.get(group.id) ?? []) : [];
          return (
            <Table
              key={group?.id ?? "empty"}
              size="small"
              aria-label={group?.report_name ?? "Other Reports"}
              sx={{
                tableLayout: "fixed",
                minWidth: staff ? 860 : 740,
                ...separatedRowsTableSx,
                mt: index ? 1 : 0,
                overflowWrap: "anywhere",
                "& tr > :nth-child(-n+2):not(:last-child), & td:only-child": {
                  pl: "16px !important",
                },
                "& td:last-of-type": { pr: "16px !important" },
              }}
            >
              <colgroup>
                {columns.map((name, i) => (
                  <col key={name} style={{ width: widths[i] }} />
                ))}
              </colgroup>
              {index === 0 && (
                <TableHead>
                  <TableRow>
                    {columns.map((name) => (
                      <SubmitTableHeadCell
                        key={name}
                        align={name === "Actions" ? "right" : "left"}
                      >
                        {name}
                      </SubmitTableHeadCell>
                    ))}
                  </TableRow>
                </TableHead>
              )}
              <TableBody>
                {!group ? (
                  <TableRow>
                    <SubmitTableCell
                      colSpan={columns.length}
                      sx={{
                        backgroundColor: BCDesignTokens.themeBlue10,
                        borderRadius: 1,
                        border: `1px solid ${BCDesignTokens.themeBlue20}`,
                      }}
                    >
                      <Box
                        sx={{
                          display: "flex",
                          height: "40px",
                          alignItems: "center",
                        }}
                      >
                        No documents have been submitted yet.
                      </Box>
                    </SubmitTableCell>
                  </TableRow>
                ) : (
                  <>
                    <SubmitTableRow
                      sx={{ bgcolor: BCDesignTokens.themeBlue10 }}
                    >
                      <SubmitTableCell
                        colSpan={staff ? columns.length - 1 : columns.length}
                        sx={{
                          fontWeight: BCDesignTokens.typographyFontWeightsBold,
                        }}
                      >
                        {group.report_name} - {group.phase}{" "}
                        <FrequencyBadge frequency={group.frequency} />
                      </SubmitTableCell>
                      {staff && reportPackage && (
                        <SubmitTableCell align="right">
                          <PermissionsGate scopes={EAO_REPORT_UPLOAD_SCOPES}>
                            <MoveReportButton
                              projectId={reportPackage.account_project_id}
                              group={group}
                              count={files.length}
                              packages={destinations}
                            />
                          </PermissionsGate>
                        </SubmitTableCell>
                      )}
                    </SubmitTableRow>
                    {files.map((doc) => (
                      <SubmitTableRow key={doc.id}>
                        <SubmitTableCell>
                          <ConditionBadge
                            conditionNumber={group.condition_reference}
                          />
                        </SubmitTableCell>
                        <SubmitTableCell>
                          <DocumentNameCell submission={doc} />
                        </SubmitTableCell>
                        <SubmitTableCell>
                          {doc.is_eao_uploaded ? "EAO" : doc.submitted_by}
                        </SubmitTableCell>
                        <SubmitTableCell>{group.submitted_on}</SubmitTableCell>
                        <SubmitTableCell>
                          {staff ? (
                            <SubmissionStatusChip
                              showIcon
                              status={
                                isEaoUploaded(doc)
                                  ? "UPLOADED_BY_EAO"
                                  : doc.status
                              }
                              label={getDocumentStatusLabel(doc)}
                            />
                          ) : (
                            <StatusChip
                              label={getDocumentStatusLabel(doc)}
                              theme={getDocumentStatusTheme(doc)}
                            />
                          )}
                        </SubmitTableCell>
                        {staff && reportPackage && (
                          <SubmitTableCell align="right">
                            <StaffActionsCell
                              submission={doc}
                              reportPackage={reportPackage}
                            />
                          </SubmitTableCell>
                        )}
                      </SubmitTableRow>
                    ))}
                  </>
                )}
              </TableBody>
            </Table>
          );
        })}
      </TableContainer>
    </>
  );
}
