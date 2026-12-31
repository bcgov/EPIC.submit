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
  /** Form field name; its react-hook-form validation error shows under the control. */
  name: string;
  label: string;
  /** Adds a regular-weight " (optional)" after the label. */
  optional?: boolean;
  helperText?: ReactNode;
  /** Error for forms that do not use react-hook-form. When set, it wins over the form context. */
  error?: string;
  /** Removes the 600px limit, for multi-line and rich text fields. */
  fullWidth?: boolean;
  /**
   * True when the control prints its own error (ControlledTextField does). The error is then not
   * repeated here, and describedBy points at the control's own error element.
   */
  controlShowsError?: boolean;
  children: (control: ConfigFieldControlProps) => ReactNode;
}>;

const LABEL_LINE_HEIGHT = "1.5rem";

/**
 * One configuration field: bold label, helper text under the label, the control, then the error.
 * Fields are at most 600px wide unless fullWidth; spacing between fields is set by the parent stack.
 * Works inside or outside a react-hook-form FormProvider.
 */
export const ConfigField = ({
  name,
  label,
  optional = false,
  helperText,
  error,
  fullWidth = false,
  controlShowsError = false,
  children,
}: ConfigFieldProps) => {
  const baseId = useId();
  // Null outside a FormProvider.
  const form = useFormContext();
  const id = `${baseId}-input`;
  const labelId = `${baseId}-label`;
  const helperId = `${baseId}-helper`;
  const errorId = controlShowsError && !error ? `${id}-helper-text` : `${baseId}-error`;
  const formError = form ? get(form.formState.errors, name)?.message?.toString() : undefined;
  const errorMessage = error ?? formError;
  const describedBy = [helperText ? helperId : null, errorMessage ? errorId : null]
    .filter(Boolean)
    .join(" ");
  const showErrorHere = Boolean(errorMessage) && (Boolean(error) || !controlShowsError);

  return (
    <Box sx={{ width: "100%", maxWidth: fullWidth ? "none" : 600 }} data-testid={`config-field-${name}`}>
      <Typography
        component="label"
        id={labelId}
        htmlFor={id}
        sx={{
          display: "block",
          fontWeight: BCDesignTokens.typographyFontWeightsBold,
          fontSize: BCDesignTokens.typographyFontSizeBody,
          lineHeight: LABEL_LINE_HEIGHT,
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
            lineHeight: BCDesignTokens.typographyLineHeightsXxdense,
            fontWeight: "normal",
            color: BCDesignTokens.themeGray80,
          }}
        >
          {helperText}
        </Typography>
      )}
      <Box
        sx={{
          mt: BCDesignTokens.layoutMarginSmall,
          // The theme adds a 24px bottom margin to form controls; the parent stack sets the gap.
          "& .MuiFormControl-root": { marginBottom: 0 },
        }}
      >
        {children({ id, labelId, describedBy })}
      </Box>
      {showErrorHere && (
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
