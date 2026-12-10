import { Box, Typography, Modal } from "@mui/material";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";

type OfficialSubmissionModalProps = {
  packageName: string;
  onConfirm: () => void;
  onCancel: () => void;
};

const OfficialSubmissionModal = ({
  packageName,
  onConfirm,
  onCancel,
}: OfficialSubmissionModalProps) => {
  return (
    <Modal
      open={true}
      onClose={onCancel}
      aria-labelledby="official-submission-modal"
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Box>
        <ConfirmationModal
          title={`Submit your official ${packageName}`}
          onConfirm={onConfirm}
          onCancel={onCancel}
          confirmText="Submit Official Package"
          cancelText="Cancel"
          description={
            <Box sx={{ width: "520px" }}>
              <Typography variant="body1">
                You are submitting your official {packageName} to the EAO. This
                is not a draft. If you want the EAO to review a draft first,
                cancel and send it as an Additional Information submission.
              </Typography>
            </Box>
          }
        />
      </Box>
    </Modal>
  );
};

export default OfficialSubmissionModal;
