import { createElement } from "react";
import { Box } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { ConfigFieldControlProps } from "./ConfigField";

type SelectOption = { value: string | number; label: string };

/**
 * Show the selected option's label in the primary text colour, including an option whose value is "".
 * ControlledSelect would otherwise show an empty value as placeholder grey, so "None" looks empty.
 * Passed through slotProps.select, it wins over ControlledSelect's own renderValue (mergeSlotProps
 * spreads the passed props after its defaults).
 */
export const optionLabelRenderer = (options: SelectOption[]) => (selected: unknown) => {
  const option = options.find((item) => String(item.value) === String(selected ?? ""));
  return createElement(
    Box,
    { sx: { color: BCDesignTokens.typographyColorPrimary } },
    option?.label ?? String(selected ?? ""),
  );
};

/**
 * slotProps for a ControlledSelect inside a ConfigField, so the label and helper describe the select.
 * Pass the options to show every value, including "", as its label in the primary text colour.
 */
export const selectSlotProps = (
  { labelId, describedBy }: ConfigFieldControlProps,
  options?: SelectOption[],
) => ({
  select: {
    labelId,
    SelectDisplayProps: { "aria-describedby": describedBy || undefined },
    ...(options ? { renderValue: optionLabelRenderer(options) } : {}),
  },
});

/** slotProps for a ControlledTextField inside a ConfigField. */
export const textSlotProps = ({ describedBy }: ConfigFieldControlProps) => ({
  htmlInput: { "aria-describedby": describedBy || undefined },
});
