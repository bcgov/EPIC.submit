import CloseIcon from "@mui/icons-material/Close";
import { useId, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  TextField,
  Typography,
} from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { SubmissionPackage } from "@/models/Package";
import { QUERY_KEY } from "@/hooks/api/constants";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { formatConditionLabel } from "@/components/Shared/ConditionBadge/utils";
import { submitRequest } from "@/utils/axiosUtils";
import { formatReportPageTitle } from "./reportTitle";
import { PHASE_ORDER } from "../ReportsRecurring/constants";

type Filing = NonNullable<SubmissionPackage["report_groups"]>[number];

function getDestinations(packages: SubmissionPackage[]) {
  return packages
    .flatMap((pkg) => {
      const report = pkg.project_report;
      if (!report || pkg.is_other_reports || pkg.archived_on) return [];
      return [
        {
          id: pkg.id,
          condition:
            formatConditionLabel(
              report.condition_number,
              report.condition_subsection,
            ) ?? "",
          phaseOrder: PHASE_ORDER.indexOf(report.phase ?? ""),
          title: formatReportPageTitle(report),
        },
      ];
    })
    .sort(
      (a, b) =>
        a.condition.localeCompare(b.condition, "en", { numeric: true }) ||
        a.phaseOrder - b.phaseOrder ||
        a.title.localeCompare(b.title),
    );
}

export function MoveReportButton({
  projectId,
  group,
  count,
  packages,
}: {
  projectId: number;
  group: Filing;
  count: number;
  packages: SubmissionPackage[];
}) {
  const client = useQueryClient();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const destinations = open ? getDestinations(packages) : [];
  const condition =
    group.condition_reference.match(/^\d+/)?.[0] ?? group.condition_reference;
  const matching = destinations.filter(
    (row) => row.condition.match(/^\d+/)?.[0] === condition,
  );
  const others = destinations.filter((row) => !matching.includes(row));

  async function move() {
    const target = destinations.find((row) => String(row.id) === selected);
    if (!target) {
      setError("Select a report package.");
      return;
    }
    setSaving(true);
    try {
      await submitRequest({
        method: "post",
        url: `/packages/account-projects/${projectId}/other-reports/${group.id}/move`,
        data: { package_id: target.id },
      });
      setOpen(false);
      notify.success(`Submission moved to ${target.title}.`);
      for (const key of [
        "other-reports",
        QUERY_KEY.SUBMISSION_PACKAGE,
        QUERY_KEY.ACCOUNT_PROJECT,
        QUERY_KEY.ACCOUNT_PROJECTS,
        QUERY_KEY.USER_PROJECTS,
      ]) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    } catch (err) {
      setError(
        (isAxiosError(err) && err.response?.data?.message) ||
          "Could not move the submission.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button
        variant="outlined"
        size="small"
        onClick={() => {
          setSelected("");
          setError("");
          setOpen(true);
        }}
      >
        Move to
      </Button>
      <Dialog
        open={open}
        onClose={() => !saving && setOpen(false)}
        aria-labelledby={titleId}
      >
        <DialogTitle id={titleId}>Move Submission</DialogTitle>
        <IconButton
          aria-label="Close"
          disabled={saving}
          onClick={() => setOpen(false)}
          sx={{ position: "absolute", top: 8, right: 8 }}
        >
          <CloseIcon />
        </IconButton>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            <strong>{group.report_name}</strong> ({count}{" "}
            {count === 1 ? "document" : "documents"}) will move to the report
            package you select. The documents keep their submitter, date and
            status. This cannot be undone.
          </Typography>
          <TextField
            select
            fullWidth
            label="Report package"
            value={selected}
            slotProps={{
              select: { native: true },
              inputLabel: { shrink: true },
            }}
            helperText="Packages for the same condition are listed first."
            onChange={(event) => {
              setSelected(event.target.value);
              setError("");
            }}
          >
            <option value="">Select a report package</option>
            {[
              { label: `Condition ${condition}`, rows: matching },
              { label: "All other report packages", rows: others },
            ].map(
              ({ label, rows }) =>
                rows.length > 0 && (
                  <optgroup label={label} key={label}>
                    {rows.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.condition} {row.title}
                      </option>
                    ))}
                  </optgroup>
                ),
            )}
          </TextField>
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={saving} onClick={move}>
            Move Submission
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
