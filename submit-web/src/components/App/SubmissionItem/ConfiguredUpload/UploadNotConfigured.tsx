import { Alert } from "@mui/material";
import { SubmissionFormContainer } from "@/components/App/SubmissionItem/SubmissionFormContainer";

export const UPLOAD_NOT_CONFIGURED_MESSAGE =
  "The upload for this item has not been configured yet. Please contact the EAO administrator.";

/** Shown when an upload item type has no saved upload layout. */
export const UploadNotConfigured = () => (
  <SubmissionFormContainer>
    <Alert severity="warning" role="alert">
      {UPLOAD_NOT_CONFIGURED_MESSAGE}
    </Alert>
  </SubmissionFormContainer>
);
