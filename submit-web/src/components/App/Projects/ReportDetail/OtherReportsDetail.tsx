import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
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
  return (
    <>
      <Typography>
        Upload any report, notification or other recurring submission that is
        not listed in Reports &amp; Recurring Submissions.
      </Typography>
      {groups.length === 0 && (
        <Typography>No documents have been submitted yet.</Typography>
      )}
      {groups.map((group, index) => {
        const files = filesByFiling.get(group.id) ?? [];
        return (
          <Table key={group.id} size="small" aria-label={group.report_name}>
            {index === 0 && (
              <TableHead>
                <TableRow>
                  {columns.map((name) => (
                    <TableCell key={name}>{name}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
            )}
            <TableBody>
              <TableRow sx={{ bgcolor: "#F1F8FE" }}>
                <TableCell
                  colSpan={staff ? columns.length - 1 : columns.length}
                  sx={{ fontWeight: "bold" }}
                >
                  {group.report_name} - {group.phase}{" "}
                  <FrequencyBadge frequency={group.frequency} />
                </TableCell>
                {staff && reportPackage && (
                  <TableCell align="right">
                    <PermissionsGate scopes={EAO_REPORT_UPLOAD_SCOPES}>
                      <MoveReportButton
                        projectId={reportPackage.account_project_id}
                        group={group}
                        count={files.length}
                        packages={destinations}
                      />
                    </PermissionsGate>
                  </TableCell>
                )}
              </TableRow>
              {files.map((doc) => (
                <TableRow key={doc.id}>
                  <TableCell>{group.condition_reference}</TableCell>
                  <TableCell>
                    <DocumentNameCell submission={doc} />
                  </TableCell>
                  <TableCell>
                    {doc.is_eao_uploaded ? "EAO" : doc.submitted_by}
                  </TableCell>
                  <TableCell>{group.submitted_on}</TableCell>
                  <TableCell>
                    <StatusChip
                      label={getDocumentStatusLabel(doc)}
                      theme={getDocumentStatusTheme(doc)}
                    />
                  </TableCell>
                  {staff && reportPackage && (
                    <TableCell align="right">
                      <StaffActionsCell
                        submission={doc}
                        reportPackage={reportPackage}
                      />
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        );
      })}
    </>
  );
}
