import {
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
    "Cond. #",
    "Document Name",
    "Submitted By",
    "Date Submitted",
    "Status",
  ];
  if (staff) columns.push("Actions");
  // Let Document Name take the remaining space in every filing.
  const widths = staff
    ? [90, undefined, 147, 147, 147, 120]
    : [90, undefined, 173, 154, 155];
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
      {groups.length === 0 && (
        <Typography>No documents have been submitted yet.</Typography>
      )}
      <TableContainer sx={{ minWidth: 0 }}>
        {groups.map((group, index) => {
          const files = filesByFiling.get(group.id) ?? [];
          return (
            <Table
              key={group.id}
              size="small"
              aria-label={group.report_name}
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
                <SubmitTableRow sx={{ bgcolor: BCDesignTokens.themeBlue10 }}>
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
                      <StatusChip
                        label={getDocumentStatusLabel(doc)}
                        theme={getDocumentStatusTheme(doc)}
                      />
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
              </TableBody>
            </Table>
          );
        })}
      </TableContainer>
    </>
  );
}
