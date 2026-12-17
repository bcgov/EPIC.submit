import { Box, Grid, Typography } from "@mui/material";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import ControlledDatePicker from "@/components/Shared/ControlledFormFields/ControlledDatePicker";
import { FormProvider, useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import dayjs from "dayjs";
import OpenUpdateRequestsAlertModal from "./OpenUpdateRequestsAlertModal";

const ApproveSubmissionFormSchema = yup.object().shape({
  decisionDate: yup
    .date()
    .transform((value, original) =>
      dayjs.isDayjs(original) ? original.toDate() : value,
    )
    .required("Decision Date is required"),
});

type ApproveSubmissionForm = yup.InferType<typeof ApproveSubmissionFormSchema>;

export type DecisionWording = "approval" | "acceptance";

type ApproveSubmissionModalProps = {
  onConfirm: (data: ApproveSubmissionForm) => void;
  onCancel: () => void;
  hasOpenUpdateRequests: boolean;
  openRequestSectionNames: string[];
  /** "acceptance" words the modal for a package that is accepted rather than approved. */
  wording?: DecisionWording;
};

const ApproveSubmissionModal = ({
  onConfirm,
  onCancel,
  hasOpenUpdateRequests,
  openRequestSectionNames,
  wording = "approval",
}: ApproveSubmissionModalProps) => {
  const isAcceptance = wording === "acceptance";
  const methods = useForm<ApproveSubmissionForm>({
    resolver: yupResolver(ApproveSubmissionFormSchema),
    mode: "onChange",
    defaultValues: {
      decisionDate: new Date(),
    },
  });

  // Show alert modal when there are open update requests
  if (hasOpenUpdateRequests) {
    return (
      <OpenUpdateRequestsAlertModal
        onClose={onCancel}
        openRequestSectionNames={openRequestSectionNames}
      />
    );
  }

  // Show confirmation modal when no blocking requests
  return (
    <ConfirmationModal
      title={isAcceptance ? "Accept Submission" : "Approve Submission"}
      onConfirm={methods.handleSubmit((data) => {
        onConfirm(data);
      })}
      onSecondaryAction={onCancel}
      confirmText={isAcceptance ? "Confirm Acceptance" : "Approve Submission"}
      secondaryActionText="Cancel"
      confirmDisabled={!methods.formState.isValid}
      description={
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            gap: 2,
            width: "520px",
          }}
        >
          <Typography variant="body1">
            {isAcceptance
              ? "You are confirming that this package has been accepted by the appropriate decision maker."
              : "You are confirming this Initial Project Description & Engagement Plan is approved."}
          </Typography>
          <Typography variant="body1">
            {`This decision will be recorded internally. No further changes can be made to this package after it has been ${isAcceptance ? "accepted" : "approved"}.`}
          </Typography>
          <FormProvider {...methods}>
            <Grid container spacing={2}>
              <Grid size={12}>
                <Typography variant="body1" sx={{
                  fontWeight: "bold"
                }}>
                  Decision Date
                </Typography>
              </Grid>
              <Grid sx={{ pt: "0px !important" }} size={12}>
                <ControlledDatePicker
                  name="decisionDate"
                  disableFuture
                  sx={{ mb: 0 }}
                />
              </Grid>
            </Grid>
          </FormProvider>
        </Box>
      }
    />
  );
};

export default ApproveSubmissionModal;
