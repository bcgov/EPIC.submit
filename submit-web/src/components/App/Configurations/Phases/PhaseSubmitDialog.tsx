import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useUpdatePhaseSubmit } from "@/hooks/api/usePhaseAdmin";
import { PhaseLookup } from "@/models/PackageTypeAdmin";
import { getApiErrorMessage } from "@/utils/apiError";

export type PhaseSubmitTarget = Pick<
  PhaseLookup,
  "id" | "label" | "work_count" | "package_type_count"
>;

type PhaseSubmitDialogProps = Readonly<{
  open: boolean;
  phase: PhaseSubmitTarget;
  /** True to turn submissions on, false to turn them off. */
  enable: boolean;
  onClose: () => void;
}>;

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

export const PhaseSubmitDialog = ({
  open,
  phase,
  enable,
  onClose,
}: PhaseSubmitDialogProps) => {
  const [error, setError] = useState<string | null>(null);
  const { mutate: updatePhase, isPending } = useUpdatePhaseSubmit();
  const works = plural(phase.work_count, "work");
  const packageTypes = plural(phase.package_type_count, "package type");

  const handleConfirm = () => {
    setError(null);
    updatePhase(
      { phaseId: phase.id, enableSubmit: enable },
      {
        onSuccess: () => {
          notify.success(
            enable
              ? `Submissions turned on for ${phase.label}`
              : `Submissions turned off for ${phase.label}`,
          );
          onClose();
        },
        onError: (err: unknown) => setError(getApiErrorMessage(err, "Failed to update the phase")),
      },
    );
  };

  return (
    <Dialog open={open} onClose={onClose} aria-labelledby="phase-submit-title" fullWidth maxWidth="sm">
      <DialogTitle id="phase-submit-title">
        {enable ? `Turn on submissions for ${phase.label}?` : `Turn off submissions for ${phase.label}?`}
      </DialogTitle>
      <DialogContent>
        {enable ? (
          <DialogContentText component="div">
            <p>
              {works} in this phase can be onboarded to EPIC.submit as soon as you turn on
              submissions. Proponents can then create the {packageTypes} set up for this phase.
            </p>
            <p>
              Works in this phase that are already onboarded get their mandatory packages the next time
              EPIC.submit updates from EPIC.track.
            </p>
            <p>If you turn submissions off later, onboarded works and packages already created stay.</p>
          </DialogContentText>
        ) : (
          <DialogContentText component="div">
            <p>
              Proponents can no longer create the {packageTypes} set up for this phase, and the {works} in
              it can no longer be onboarded.
            </p>
            <p>Works already onboarded and packages already created stay.</p>
          </DialogContentText>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button variant="outlined" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <LoadingButton
          variant="contained"
          color={enable ? "primary" : "error"}
          onClick={handleConfirm}
          loading={isPending}
        >
          {enable ? "Turn on submissions" : "Turn off submissions"}
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
};
