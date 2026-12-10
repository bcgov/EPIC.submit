import { ReactNode } from "react";
import { Box, SxProps, Theme, Typography } from "@mui/material";
import { BCDesignTokens, EAOColors } from "epic.theme";

type UploadSectionViewProps = Readonly<{
  /** Bold heading above the upload area. */
  heading: string;
  /** Helper text under the heading; line breaks are kept. */
  description?: string;
  /** Shown instead of the description when there is none. */
  fallbackHelperText?: ReactNode;
  /** Right-aligned content on the heading row, such as a Request Update link. */
  headerAction?: ReactNode;
  /** Extra styles for the heading row. */
  headingRowSx?: SxProps<Theme>;
  /** Extensions shown in the caption, without a dot. */
  acceptedFileTypes: string[];
  /** Size limit shown in the caption. */
  maxFileSizeMb: number;
  /** Validation message shown under the caption. */
  errorMessage?: string;
  /** The dropzone. */
  children: ReactNode;
}>;

/**
 * The look shared by every upload section: heading, helper text, dropzone, the
 * "Accepted file types / Max file size" caption and the validation message.
 * Where files are stored is up to the caller.
 */
export const UploadSectionView = ({
  heading,
  description,
  fallbackHelperText,
  headerAction,
  headingRowSx,
  acceptedFileTypes,
  maxFileSizeMb,
  errorMessage,
  children,
}: UploadSectionViewProps) => (
  <>
    <Box sx={{ flexDirection: "column", display: "flex" }}>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          ...headingRowSx,
        }}
      >
        <Typography
          variant="body1"
          color={BCDesignTokens.typographyColorPrimary}
          sx={{ fontWeight: 700 }}
        >
          {heading}
        </Typography>
        {headerAction}
      </Box>
      {description ? (
        <Typography
          variant="body2"
          sx={{
            color: BCDesignTokens.typographyColorPlaceholder,
            whiteSpace: "pre-line",
          }}
        >
          {description}
        </Typography>
      ) : (
        fallbackHelperText
      )}
    </Box>
    {children}
    <Typography variant="body2" sx={{ color: EAOColors.ProponentDark }}>
      {`Accepted file types: ${acceptedFileTypes.join(", ")}. Max file size: ${maxFileSizeMb} MB.`}
    </Typography>
    {errorMessage && (
      <Typography
        variant="body2"
        sx={{ color: BCDesignTokens.typographyColorDanger, mt: 0.5 }}
      >
        {errorMessage}
      </Typography>
    )}
  </>
);
