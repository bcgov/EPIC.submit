import { useState } from "react";
import { Box, Checkbox, FormControlLabel, Typography } from "@mui/material";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import { UnverifiedChange } from "@/utils/unverifiedChanges";
import UnverifiedChangesList from "./UnverifiedChangesList";

type AcceptUpdateModalProps = {
  documents: UnverifiedChange[];
  geospatialDocuments: UnverifiedChange[];
  onConfirm: (verifyDocuments: boolean) => void;
  onCancel: () => void;
};

const verifyLabel = (count: number) =>
  count === 1
    ? "Mark this document as verified"
    : `Mark these ${count} documents as verified`;

const AcceptUpdateModal = ({
  documents,
  geospatialDocuments,
  onConfirm,
  onCancel,
}: AcceptUpdateModalProps) => {
  const [verifyDocuments, setVerifyDocuments] = useState(true);
  const hasDocuments = documents.length > 0;

  return (
    <ConfirmationModal
      title="Accept Update"
      confirmText="Accept Update"
      cancelText="Cancel"
      onConfirm={() => onConfirm(hasDocuments && verifyDocuments)}
      onCancel={onCancel}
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
            Accepting closes this update request.
          </Typography>
          {hasDocuments && (
            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={verifyDocuments}
                    onChange={(event) =>
                      setVerifyDocuments(event.target.checked)
                    }
                  />
                }
                label={verifyLabel(documents.length)}
              />
              <UnverifiedChangesList
                documents={documents}
                ariaLabel="Documents to verify"
              />
            </Box>
          )}
          {geospatialDocuments.length > 0 && (
            <Box>
              <Typography variant="body1" sx={{ fontWeight: "bold" }}>
                Geospatial files must be verified by a member of the GIS team
              </Typography>
              <UnverifiedChangesList
                documents={geospatialDocuments}
                ariaLabel="Geospatial files"
              />
            </Box>
          )}
        </Box>
      }
    />
  );
};

export default AcceptUpdateModal;
