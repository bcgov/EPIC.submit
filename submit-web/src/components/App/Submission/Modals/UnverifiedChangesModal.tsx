import { Box, Typography } from "@mui/material";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import { UnverifiedChange } from "@/utils/unverifiedChanges";
import UnverifiedChangesList from "./UnverifiedChangesList";

type UnverifiedChangesModalProps = {
  documents: UnverifiedChange[];
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Warns staff that the proponent already changed documents that nobody has
 * verified yet, before an update request is sent. Cancelling only closes the
 * modal, so the flagged sections and Request Notes stay as they were.
 */
const UnverifiedChangesModal = ({
  documents,
  onConfirm,
  onCancel,
}: UnverifiedChangesModalProps) => (
  <ConfirmationModal
    title="Unverified Changes"
    confirmText="Send Request"
    cancelText="Cancel"
    onConfirm={onConfirm}
    onCancel={onCancel}
    description={
      <Box
        sx={{ display: "flex", flexDirection: "column", gap: 2, width: "520px" }}
      >
        <Typography variant="body1">
          {`The proponent has submitted ${documents.length} new or replaced documents that have not been verified yet. They may already include the changes you are requesting.`}
        </Typography>
        <UnverifiedChangesList
          documents={documents}
          ariaLabel="Unverified documents"
        />
      </Box>
    }
  />
);

export default UnverifiedChangesModal;
