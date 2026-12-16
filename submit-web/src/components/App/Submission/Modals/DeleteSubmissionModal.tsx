import { Box, Typography, Modal } from "@mui/material";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";

type DeleteSubmissionModalProps = {
  submissionName: string;
  onConfirm: () => void;
  onCancel: () => void;
  isDeleting?: boolean;
};

const DeleteSubmissionModal = ({
  submissionName,
  onConfirm,
  onCancel,
  isDeleting = false,
}: DeleteSubmissionModalProps) => {
  return (
    <Modal
      open={true}
      onClose={onCancel}
      aria-labelledby="delete-submission-modal"
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Box>
        <ConfirmationModal
          title="Delete this submission?"
          onConfirm={onConfirm}
          onCancel={onCancel}
          confirmText="Delete"
          confirmButtonColor="error"
          confirmDisabled={isDeleting}
          cancelText="Cancel"
          description={
            <Box sx={{ width: "520px" }}>
              <Typography variant="body1">
                {`${submissionName} and its documents will be deleted. This cannot be undone.`}
              </Typography>
            </Box>
          }
        />
      </Box>
    </Modal>
  );
};

export default DeleteSubmissionModal;
