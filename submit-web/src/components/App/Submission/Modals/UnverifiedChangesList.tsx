import { Box, List, ListItem, Typography } from "@mui/material";
import { SubmissionStatusChip } from "@/components/App/SubmissionStatusChip";
import { NON_CANONICAL_SUBMISSION_STATUS } from "@/models/Submission";
import { UnverifiedChange } from "@/utils/unverifiedChanges";

type UnverifiedChangesListProps = {
  documents: UnverifiedChange[];
  ariaLabel: string;
};

const BADGE_STATUS = {
  NEW_DOCUMENT: NON_CANONICAL_SUBMISSION_STATUS.NEW_DOCUMENT,
  NEW_VERSION: NON_CANONICAL_SUBMISSION_STATUS.NEW_VERSION,
} as const;

const UnverifiedChangesList = ({
  documents,
  ariaLabel,
}: UnverifiedChangesListProps) => (
  <List dense disablePadding aria-label={ariaLabel}>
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
);

export default UnverifiedChangesList;
