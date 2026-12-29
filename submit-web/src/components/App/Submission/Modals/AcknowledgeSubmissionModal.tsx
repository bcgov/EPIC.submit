import { Fragment } from "react";
import { Box, List, ListItem, Typography } from "@mui/material";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlined";
import { BCDesignTokens } from "epic.theme";
import WarningBox from "@/components/Shared/Layouts/WarningBox";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import { getSubmissionItemLabel } from "@/utils";

type AcknowledgeSubmissionModalProps = {
  onConfirm: () => void;
  onCancel: () => void;
  hasOpenUpdateRequests: boolean;
  openRequestSectionNames: string[];
  /** Approval types A and B: acknowledging withdraws open update requests and locks the package. */
  closesUpdateRequests: boolean;
};

const OpenRequestsWarning = ({
  sectionNames,
  closesUpdateRequests,
}: {
  sectionNames: string[];
  closesUpdateRequests: boolean;
}) => (
  <WarningBox sx={{ p: 1.5 }}>
    <Box sx={{ display: "flex", gap: 1.5 }}>
      <ErrorOutlineIcon sx={{ color: BCDesignTokens.supportBorderColorWarning }} />
      <Box>
        <Typography variant="body1" sx={{ fontWeight: 700 }}>
          Open Update Requests
        </Typography>
        {closesUpdateRequests ? (
          <Typography variant="body2">
            The following sections have open update requests:{" "}
            {sectionNames.map((sectionName, index) => (
              <Fragment key={sectionName}>
                {index > 0 && ", "}
                <strong>{getSubmissionItemLabel(sectionName)}</strong>
              </Fragment>
            ))}
            . Acknowledging the submission will withdraw these requests, and the
            proponent will no longer be able to submit documents for them.
          </Typography>
        ) : (
          <>
            <Typography variant="body2">
              The following sections have open update requests:
            </Typography>
            <List sx={{ listStyleType: "disc", pl: 4, py: 0 }}>
              {sectionNames.map((sectionName) => (
                <ListItem
                  key={sectionName}
                  sx={{ display: "list-item", p: 0, fontWeight: 700 }}
                >
                  {getSubmissionItemLabel(sectionName)}
                </ListItem>
              ))}
            </List>
          </>
        )}
      </Box>
    </Box>
  </WarningBox>
);

const AcknowledgeSubmissionModal = ({
  onConfirm,
  onCancel,
  hasOpenUpdateRequests,
  openRequestSectionNames,
  closesUpdateRequests,
}: AcknowledgeSubmissionModalProps) => {
  // Type C keeps its update requests open after acknowledgement, so it keeps the old wording.
  const showTypeCOpenRequestsBody = hasOpenUpdateRequests && !closesUpdateRequests;

  return (
    <ConfirmationModal
      title="Acknowledge Submission"
      onConfirm={onConfirm}
      onSecondaryAction={onCancel}
      confirmText="Confirm Acknowledgement"
      secondaryActionText="Cancel"
      description={
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2, width: "520px" }}>
          {hasOpenUpdateRequests && (
            <OpenRequestsWarning
              sectionNames={openRequestSectionNames}
              closesUpdateRequests={closesUpdateRequests}
            />
          )}
          {showTypeCOpenRequestsBody ? (
            <Typography variant="body1">
              The proponent will receive an email acknowledging receipt of the
              submission, but the package will remain open until all open update
              requests are either withdrawn or until documents are resubmitted and
              acknowledged.
            </Typography>
          ) : (
            <>
              <Typography variant="body1">
                The proponent will receive an automated email confirming the EAO
                has acknowledged receipt of the submission. Once acknowledged,
                the proponent will no longer be able to submit additional
                documents.
              </Typography>
              <Typography variant="body1">
                {closesUpdateRequests
                  ? "If you need to allow the proponent to resubmit some documents, send an Update Request before acknowledging the submission."
                  : "If you need to allow the proponent to resubmit some documents, you can send an Update Request before or after acknowledging the submission. When an Update Request is open, the submission package will remain open for the proponent to resubmit documents."}
              </Typography>
            </>
          )}
        </Box>
      }
    />
  );
};

export default AcknowledgeSubmissionModal;
