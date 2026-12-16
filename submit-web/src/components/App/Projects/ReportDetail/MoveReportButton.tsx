import { BCDesignTokens } from "epic.theme";
import { openModal, useModal } from "@/components/Shared/Modals/modalStore";
import { modalStyle } from "@/components/Shared/Modals/constants";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CloseIcon from "@mui/icons-material/Close";
import { useId, useState } from "react";
import {
  Alert,
  Button,
  Box,
  Divider,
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

type MoveProps = {
  projectId: number;
  group: Filing;
  count: number;
  packages: SubmissionPackage[];
};

export function MoveReportButton(props: MoveProps) {
  return (
    <Button
      variant="outlined"
      size="small"
      startIcon={<ArrowForwardIcon />}
      aria-label={`Move ${props.group.report_name} to a report package`}
      sx={{
        backgroundColor: BCDesignTokens.surfaceColorBackgroundWhite,
        whiteSpace: "nowrap",
        "&:hover": {
          backgroundColor: BCDesignTokens.surfaceColorBackgroundWhite,
        },
      }}
      onClick={() => openModal(<MoveReportModal {...props} />)}
    >
      Move to
    </Button>
  );
}

function MoveReportModal({ projectId, group, count, packages }: MoveProps) {
  const { setClose } = useModal();
  const client = useQueryClient();
  const titleId = useId();

  const [selected, setSelected] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const destinations = getDestinations(packages);
  const condition =
    group.condition_reference.match(/^\d+/)?.[0] ?? group.condition_reference;
  const matching = destinations.filter(
    (row) => row.condition.match(/^\d+/)?.[0] === condition,
  );
  const others = destinations.filter((row) => !matching.includes(row));

  async function move() {
    const target = destinations.find((row) => String(row.id) === selected);
    if (!target) {
      setFieldError("Select a report package.");
      return;
    }
    const currentModal = useModal.getState().modalContent;
    setSaving(true);
    try {
      await submitRequest({
        method: "post",
        url: `/packages/account-projects/${projectId}/other-reports/${group.id}/move`,
        data: { package_id: target.id },
      });
      if (useModal.getState().modalContent === currentModal) setClose();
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
    <Box
      sx={modalStyle}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <DialogTitle id={titleId}>Move Submission</DialogTitle>
      <IconButton
        aria-label="Close"
        disabled={saving}
        onClick={setClose}
        sx={{ position: "absolute", top: 8, right: 8 }}
      >
        <CloseIcon />
      </IconButton>
      <Divider />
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
          disabled={saving}
          value={selected}
          slotProps={{
            select: { native: true },
            inputLabel: { shrink: true },
          }}
          error={Boolean(fieldError)}
          helperText={
            fieldError || "Packages for the same condition are listed first."
          }
          onChange={(event) => {
            setSelected(event.target.value);
            setFieldError("");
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
      <Divider />
      <DialogActions sx={{ p: 2 }}>
        <Button
          color="secondary"
          sx={{ border: 0 }}
          disabled={saving}
          onClick={setClose}
        >
          Cancel
        </Button>
        <LoadingButton variant="contained" loading={saving} onClick={move}>
          Move Submission
        </LoadingButton>
      </DialogActions>
    </Box>
  );
}
