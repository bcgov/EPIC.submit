import {
  Link,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Typography,
} from "@mui/material";
import { SubmissionPackage } from "@/models/Package";
import { SubmissionStatusChip } from "@/components/App/SubmissionStatusChip";
import { ReportsColGroup } from "./ReportsColGroup";
import { ReportsAudience } from "./reportStatus";

type Props = { projectId: number; audience: ReportsAudience };
const title = "Other Reports & Recurring Submissions";

function OtherReportsLink({ projectId, audience }: Props) {
  return (
    <Link
      href={`/${audience}/projects/${projectId}/other-reports`}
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
  const link = projectId ? <OtherReportsLink projectId={projectId} audience={audience} /> : title;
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

export function OtherReportsRow({ pkg, projectId, audience }: Props & { pkg?: SubmissionPackage }) {
  const latest = pkg?.other_reports_summary;
  return (
    <Table size="small" aria-label={title}>
      <ReportsColGroup />
      <TableBody>
        <TableRow>
          <TableCell />
          <TableCell>
            <OtherReportsLink projectId={projectId} audience={audience} />
          </TableCell>
          <TableCell>{latest && "Latest Submission:"}</TableCell>
          <TableCell>{latest?.report_name}</TableCell>
          <TableCell>{latest?.submitted_on}</TableCell>
          <TableCell align="right">
            {latest && (
              <SubmissionStatusChip
                status={
                  audience === "staff" && latest.needs_verification
                    ? "NEW_SUBMISSION"
                    : latest.status
                }
              />
            )}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}
