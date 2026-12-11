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
import { DocumentNameCell } from "./ReportSubmissionsTable";
import {
  getReportDocumentSubmissions,
  getDocumentStatusLabel,
  getDocumentStatusTheme,
} from "./reportSubmissions";

export function OtherReportsDetail({
  reportPackage,
  staff,
}: {
  reportPackage?: SubmissionPackage | null;
  staff: boolean;
}) {
  const groups = reportPackage?.report_groups ?? [];
  const documents = getReportDocumentSubmissions(reportPackage ?? undefined);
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
      {groups.map((group, index) => (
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
            <TableRow>
              <TableCell
                colSpan={columns.length}
                sx={{ bgcolor: "#F1F8FE", fontWeight: "bold" }}
              >
                {group.report_name} - {group.phase}{" "}
                <FrequencyBadge frequency={group.frequency} />
              </TableCell>
            </TableRow>
            {documents
              .filter((doc) => doc.report_group_id === group.id)
              .map((doc) => (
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
                  {staff && <TableCell />}
                </TableRow>
              ))}
          </TableBody>
        </Table>
      ))}
    </>
  );
}
