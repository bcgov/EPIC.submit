import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { BUILT_IN_UPLOAD_LAYOUTS } from "./builtInUploadLayouts";

type BuiltInLayoutDialogProps = Readonly<{
  open: boolean;
  itemType: AdminItemType;
  onClose: () => void;
}>;

/** Read-only view of an upload layout that is coded in the application. */
export const BuiltInLayoutDialog = ({ open, itemType, onClose }: BuiltInLayoutDialogProps) => {
  const layout = BUILT_IN_UPLOAD_LAYOUTS[itemType.name];

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" aria-labelledby="built-in-layout-title">
      <DialogTitle id="built-in-layout-title">Upload layout: {itemType.name}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="info">
            This layout is coded in the application, including the update forms, so it cannot be changed
            here. The sections below show what proponents see today.
          </Alert>
          {layout ? (
            layout.sections.map((section) => (
              <Box
                key={section.folder}
                role="group"
                aria-label={section.label}
                sx={{
                  border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
                  borderRadius: "4px",
                  p: 2,
                }}
              >
                <Typography sx={{ fontWeight: 700 }}>{section.label}</Typography>
                {section.description && <Typography variant="body2">{section.description}</Typography>}
                <Typography variant="caption" component="div">
                  {section.role === "main" ? "Main document" : "Supporting documents"} · folder {section.folder}
                  {section.max_files ? ` · up to ${section.max_files} file${section.max_files === 1 ? "" : "s"}` : ""}
                </Typography>
                {section.max_files_message && (
                  <Typography variant="caption" component="div">
                    Message when exceeded: {section.max_files_message}
                  </Typography>
                )}
              </Box>
            ))
          ) : (
            <Typography variant="body2">No layout details are available for this item type.</Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="contained" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
};