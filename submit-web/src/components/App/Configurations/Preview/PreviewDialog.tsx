import { ReactNode } from "react";
import { Alert, AppBar, Box, Button, Dialog, Toolbar, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";

type PreviewDialogProps = Readonly<{
  open: boolean;
  /** What is previewed, for example "Preview: Detailed Project Description". */
  title: string;
  onClose: () => void;
  children: ReactNode;
}>;

/** Full-screen frame for a preview with sample data. Nothing inside it saves or submits. */
export const PreviewDialog = ({ open, title, onClose, children }: PreviewDialogProps) => (
  <Dialog fullScreen open={open} onClose={onClose} aria-labelledby="preview-dialog-title">
    <AppBar
      position="sticky"
      elevation={0}
      sx={{
        backgroundColor: BCDesignTokens.surfaceColorBackgroundWhite,
        color: BCDesignTokens.typographyColorPrimary,
        borderBottom: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
      }}
    >
      <Toolbar sx={{ gap: 2 }}>
        <Typography
          id="preview-dialog-title"
          component="h2"
          sx={{ flex: 1, fontWeight: BCDesignTokens.typographyFontWeightsBold }}
        >
          {title}
        </Typography>
        <Button variant="contained" onClick={onClose}>
          Close preview
        </Button>
      </Toolbar>
    </AppBar>
    <Box sx={{ backgroundColor: BCDesignTokens.surfaceColorBackgroundLightGray, minHeight: "100%", p: 3 }}>
      <Alert severity="info" sx={{ mb: 3 }}>
        This preview uses sample data to show how the page will look. Nothing here is saved or submitted,
        and the buttons and links don&apos;t do anything.
      </Alert>
      {/* Clicks inside the preview do nothing: it is a picture of the page. */}
      <Box
        data-testid="preview-content"
        onClickCapture={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onDropCapture={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        sx={{ backgroundColor: BCDesignTokens.surfaceColorBackgroundWhite, p: 3 }}
      >
        {children}
      </Box>
    </Box>
  </Dialog>
);
