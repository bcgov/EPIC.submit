import { Box, List, ListItem, Typography } from "@mui/material";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import { SubmissionStatusChip } from "@/components/App/SubmissionStatusChip";
import { NON_CANONICAL_SUBMISSION_STATUS } from "@/models/Submission";
import { UnverifiedChange } from "@/utils/unverifiedChanges";

type UnverifiedChangesModalProps = {
  documents: UnverifiedChange[];
  onConfirm: () => void;
  onCancel: () => void;
};

const BADGE_STATUS = {
  NEW_DOCUMENT: NON_CANONICAL_SUBMISSION_STATUS.NEW_DOCUMENT,
  NEW_VERSION: NON_CANONICAL_SUBMISSION_STATUS.NEW_VERSION,
} as const;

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
        <List dense disablePadding aria-label="Unverified documents">
          {documents.map((document) => (
            <ListItem
              key={document.submissionId}
              disableGutters
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 2,
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: "bold" }}>
                  {document.sectionName}
                </Typography>
                <Typography variant="body2" sx={{ wordBreak: "break-all" }}>
                  {document.fileName}
                </Typography>
              </Box>
              <SubmissionStatusChip status={BADGE_STATUS[document.badge]} />
            </ListItem>
          ))}
        </List>
      </Box>
    }
  />
);

export default UnverifiedChangesModal;
