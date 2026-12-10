import { Box, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { hasHtml, isBlankRichText, renderIntroHtml } from "./introHtml";

type UploadIntroProps = Readonly<{
  /** The introduction saved in the upload configuration: rich text, or plain text from an older config. */
  intro?: string | null;
}>;

/** The introduction shown above the upload sections. Rich text is sanitized before it is displayed. */
export const UploadIntro = ({ intro }: UploadIntroProps) => {
  if (!intro || isBlankRichText(intro)) return null;

  if (!hasHtml(intro)) {
    return (
      <Typography variant="body2" sx={{ whiteSpace: "pre-line" }}>
        {intro}
      </Typography>
    );
  }

  return (
    <Box
      data-testid="upload-intro"
      sx={{
        typography: "body2",
        "& p": { m: 0, mb: 1 },
        "& p:last-child": { mb: 0 },
        "& ul, & ol": { my: 1, pl: 3 },
        "& a": {
          color: BCDesignTokens.themeBlue100,
          textDecoration: "underline",
        },
      }}
      dangerouslySetInnerHTML={{ __html: renderIntroHtml(intro) }}
    />
  );
};
