import { ReactNode, useId } from "react";
import { Box, Typography } from "@mui/material";
import { useFormContext } from "react-hook-form";
import { BCDesignTokens } from "epic.theme";
import get from "lodash/get";

export type ReportFormFieldControlProps = {
  id: string;
  labelId: string;
  describedBy: string;
};

type ReportFormFieldProps = Readonly<{
  name: string;
  label: string;
  /** Adds a grey, regular-weight " (optional)" after the label. */
  optional?: boolean;
  helperText?: ReactNode;
  /** True when the control prints its own error (ControlledTextField does). */
  controlShowsError?: boolean;
  children: (control: ReportFormFieldControlProps) => ReactNode;
}>;

/**
 * One upload-page field: bold label, helper text under the label, the control, then the error.
 * Same look as the configuration screens' ConfigField; merge the two once both are released.
 */
export const ReportFormField = ({
  name,
  label,
  optional = false,
  helperText,
  controlShowsError = false,
  children,
}: ReportFormFieldProps) => {
  const baseId = useId();
  const {
    formState: { errors },
  } = useFormContext();
  const id = `${baseId}-input`;
  const labelId = `${baseId}-label`;
  const helperId = `${baseId}-helper`;
  const errorId = controlShowsError ? `${id}-helper-text` : `${baseId}-error`;
  const errorMessage = get(errors, name)?.message?.toString();
  const describedBy = [
    helperText ? helperId : null,
    errorMessage ? errorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Box
      sx={{ width: "100%", maxWidth: 600 }}
      data-testid={`report-field-${name}`}
    >
      <Typography
        component="label"
        id={labelId}
        htmlFor={id}
        sx={{
          display: "block",
          fontWeight: BCDesignTokens.typographyFontWeightsBold,
          fontSize: BCDesignTokens.typographyFontSizeBody,
          lineHeight: "1.5rem",
          color: BCDesignTokens.typographyColorPrimary,
        }}
      >
        {label}
        {optional && (
          <Box
            component="span"
            sx={{
              fontWeight: BCDesignTokens.typographyFontWeightsRegular,
              color: BCDesignTokens.themeGray80,
            }}
          >
            {" "}
            (optional)
          </Box>
        )}
      </Typography>
      {helperText && (
        <Typography
          id={helperId}
          sx={{
            mt: BCDesignTokens.layoutMarginXsmall,
            fontSize: BCDesignTokens.typographyFontSizeSmallBody,
            lineHeight: BCDesignTokens.typographyLineHeightsXxdense,
            color: BCDesignTokens.themeGray80,
          }}
        >
          {helperText}
        </Typography>
      )}
      <Box
        sx={{
          mt: BCDesignTokens.layoutMarginSmall,
          "& .MuiFormControl-root": { marginBottom: 0 },
        }}
      >
        {children({ id, labelId, describedBy })}
      </Box>
      {errorMessage && !controlShowsError && (
        <Typography
          id={errorId}
          sx={{
            mt: BCDesignTokens.layoutMarginXsmall,
            fontSize: BCDesignTokens.typographyFontSizeSmallBody,
            lineHeight: BCDesignTokens.typographyLineHeightsXxdense,
            color: BCDesignTokens.typographyColorDanger,
          }}
        >
          {errorMessage}
        </Typography>
      )}
    </Box>
  );
};
