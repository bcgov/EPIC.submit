import { ReactNode, useId } from "react";
import { Box, Typography } from "@mui/material";
import { useFormContext } from "react-hook-form";
import { BCDesignTokens } from "epic.theme";
import get from "lodash/get";

/** What a control inside a ConfigField needs to be labelled and described by it. */
export type ConfigFieldControlProps = {
  /** Id for the input, so the label's htmlFor points at it. */
  id: string;
  /** Id of the label, for controls that cannot use a native label (selects, switches). */
  labelId: string;
  /** Ids of the helper text and, when it shows, the error message. */
  describedBy: string;
};

type ConfigFieldProps = Readonly<{
  /** Form field name; its validation error shows under the control. */
  name: string;
  label: string;
  /** Adds a regular-weight " (optional)" after the label. */
  optional?: boolean;
  helperText?: ReactNode;
  /**
   * True when the control prints its own error (ControlledTextField does). The error is then not
   * repeated here, and describedBy points at the control's own error element.
   */
  controlShowsError?: boolean;
  children: (control: ConfigFieldControlProps) => ReactNode;
}>;

/**
 * One configuration field: bold label, helper text under the label, the control, then the error.
 * Fields are at most 600px wide; spacing between fields is set by the parent stack.
 */
export const ConfigField = ({
  name,
  label,
  optional = false,
  helperText,
  controlShowsError = false,
  children,
}: ConfigFieldProps) => {
  const baseId = useId();
  const {
    formState: { errors },
  } = useFormContext();
  const id = `${baseId}-input`;
  const labelId = `${baseId}-label`;
  const helperId = `${baseId}-helper`;
  const errorId = controlShowsError ? `${id}-helper-text` : `${baseId}-error`;
  const errorMessage = get(errors, name)?.message?.toString();
  const describedBy = [helperText ? helperId : null, errorMessage ? errorId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <Box sx={{ width: "100%", maxWidth: 600 }} data-testid={`config-field-${name}`}>
      <Typography
        component="label"
        id={labelId}
        htmlFor={id}
        sx={{
          display: "block",
          fontWeight: BCDesignTokens.typographyFontWeightsBold,
          fontSize: BCDesignTokens.typographyFontSizeBody,
          color: BCDesignTokens.typographyColorPrimary,
        }}
      >
        {label}
        {optional && <span style={{ fontWeight: "normal" }}> (optional)</span>}
      </Typography>
      {helperText && (
        <Typography
          id={helperId}
          sx={{
            mt: BCDesignTokens.layoutMarginXsmall,
            fontSize: BCDesignTokens.typographyFontSizeSmallBody,
            fontWeight: "normal",
            color: BCDesignTokens.typographyColorSecondary,
          }}
        >
          {helperText}
        </Typography>
      )}
      <Box sx={{ mt: BCDesignTokens.layoutMarginSmall }}>
        {children({ id, labelId, describedBy })}
      </Box>
      {errorMessage && !controlShowsError && (
        <Typography
          id={errorId}
          sx={{
            mt: BCDesignTokens.layoutMarginXsmall,
            fontSize: BCDesignTokens.typographyFontSizeSmallBody,
            color: BCDesignTokens.typographyColorDanger,
          }}
        >
          {errorMessage}
        </Typography>
      )}
    </Box>
  );
};
