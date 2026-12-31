import { Box, Grid, Typography } from "@mui/material";
import WarningBox from "@/components/Shared/Layouts/WarningBox";
import { Warning } from "@mui/icons-material";
import { BCDesignTokens } from "epic.theme";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import OpenUpdateRequestsAlertModal from "./OpenUpdateRequestsAlertModal";
import ControlledTextField from "@/components/Shared/ControlledFormFields/ControlledTextField";
import ControlledDatePicker from "@/components/Shared/ControlledFormFields/ControlledDatePicker";
import { FormProvider, useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import dayjs from "dayjs";
import type { DecisionWording } from "./ApproveSubmissionModal";

const RefuseSubmissionFormSchema = yup.object().shape({
  decisionDate: yup
    .date()
    .transform((value, original) =>
      dayjs.isDayjs(original) ? original.toDate() : value,
    )
    .required("Decision Date is required"),
  reason: yup.string().optional().nullable(),
});

type RefuseSubmissionForm = yup.InferType<typeof RefuseSubmissionFormSchema>;

type RefuseSubmissionModalProps = {
  onConfirm: (data: RefuseSubmissionForm) => void;
  onCancel: () => void;
  hasOpenUpdateRequests?: boolean;
  openRequestSectionNames?: string[];
  /** "acceptance" words the modal for a package that is not accepted rather than not approved. */
  wording?: DecisionWording;
};

const RefuseSubmissionModal = ({
  onConfirm,
  onCancel,
  hasOpenUpdateRequests = false,
  openRequestSectionNames = [],
  wording = "approval",
}: RefuseSubmissionModalProps) => {
  const isAcceptance = wording === "acceptance";
  const decision = isAcceptance ? "accepting" : "approving";
  const methods = useForm<RefuseSubmissionForm>({
    resolver: yupResolver(RefuseSubmissionFormSchema),
    mode: "onChange",
    defaultValues: {
      decisionDate: new Date(),
      reason: "",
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
      title={
        isAcceptance
          ? "Submission package not accepted"
          : "Submission package not approved"
      }
      onConfirm={methods.handleSubmit((data) => {
        onConfirm(data);
      })}
      confirmButtonColor={isAcceptance ? "primary" : "error"}
      onSecondaryAction={onCancel}
      confirmText={
        isAcceptance
          ? "Confirm Package is NOT Accepted"
          : "Confirm Package is not Approved"
      }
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
          <WarningBox
            sx={{
              p: 1.5,
              border: "0px",
              borderLeft: `4px solid ${BCDesignTokens.supportBorderColorWarning}`,
            }}
          >
            <Box sx={{ display: "flex", gap: 1.5 }}>
              <Warning
                sx={{ color: BCDesignTokens.supportBorderColorWarning }}
              />
              <Box>
                <Typography variant="body2">
                  {isAcceptance ? "Not accepting" : "Not approving"} this package
                  will automatically create a new package so the proponent can
                  submit again. Any open update requests will be cancelled.
                </Typography>
              </Box>
            </Box>
          </WarningBox>
          <Typography variant="body1">
            {isAcceptance
              ? "This decision will be recorded internally. No further changes can be made to this package."
              : "This decision will be recorded internally. No further changes can be made to this package after it has been approved."}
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
              <Grid size={12} sx={{ pt: "0px !important" }}>
                <ControlledDatePicker
                  name="decisionDate"
                  disableFuture
                  sx={{ mb: 0 }}
                />
              </Grid>
            </Grid>
            <Grid container spacing={2}>
              <Grid size={12}>
                <Typography variant="body1" sx={{
                  fontWeight: "bold"
                }}>
                  {`Reason for not ${decision} this package`}
                </Typography>
              </Grid>
              <Grid sx={{ pt: "0px !important" }} size={12}>
                <ControlledTextField
                  name="reason"
                  fullWidth
                  multiline
                  rows={4}
                  placeholder={`Provide a reason for not ${decision} this package (optional)...`}
                  helperText={
                    <Typography
                      variant="body2"
                      component="span"
                      sx={{ fontSize: "12px" }}
                    >
                      <strong>Internal note only.</strong> This reason will be
                      recorded in the submission history.
                    </Typography>
                  }
                  maxLength={500}
                />
              </Grid>
            </Grid>
          </FormProvider>
        </Box>
      }
    />
  );
};

export default RefuseSubmissionModal;
