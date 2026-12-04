import {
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
  const { mutate: updatePhase, isPending } = useUpdatePhaseSubmit();
  const works = plural(phase.work_count, "work");
  const packageTypes = plural(phase.package_type_count, "package type");

  const handleConfirm = () =>
    updatePhase(
      { phaseId: phase.id, enableSubmit: enable },
      {
        onSuccess: () => {
          notify.success(
            enable
              ? `Submissions enabled for ${phase.label}`
              : `Submissions turned off for ${phase.label}`,
          );
          onClose();
        },
        onError: (error: unknown) =>
          notify.error(getApiErrorMessage(error, "Failed to update the phase")),
      },
    );

  return (
    <Dialog open={open} onClose={onClose} aria-labelledby="phase-submit-title" fullWidth maxWidth="sm">
      <DialogTitle id="phase-submit-title">
        {enable ? `Enable submissions for ${phase.label}?` : `Turn off submissions for ${phase.label}?`}
      </DialogTitle>
      <DialogContent>
        {enable ? (
          <DialogContentText component="div">
            <p>
              {works} currently in this phase become eligible for onboarding in EPIC.submit, and the{" "}
              {packageTypes} configured for this phase are offered to proponents while a work is in it.
            </p>
            <p>
              Mandatory package types are created for works already in the phase on their next phase sync.
            </p>
          </DialogContentText>
        ) : (
          <DialogContentText component="div">
            <p>
              The {packageTypes} configured for this phase stop being offered, and {works} currently in it
              stop being eligible for onboarding.
            </p>
            <p>Packages that already exist are kept.</p>
          </DialogContentText>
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
          {enable ? "Enable submissions" : "Turn off submissions"}
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
};
