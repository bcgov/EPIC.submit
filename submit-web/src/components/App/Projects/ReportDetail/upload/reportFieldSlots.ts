import type { ReportFormFieldControlProps } from "./ReportFormField";

/** slotProps for a ControlledSelect inside a ReportFormField. */
export const reportSelectSlotProps = (
  { labelId, describedBy }: ReportFormFieldControlProps,
  required = false,
) => ({
  select: {
    labelId,
    SelectDisplayProps: {
      "aria-describedby": describedBy || undefined,
      ...(required && { "aria-required": true }),
    },
  },
});

/** slotProps for a ControlledTextField inside a ReportFormField. */
export const reportTextSlotProps = (
  { describedBy }: ReportFormFieldControlProps,
  required = false,
) => ({
  htmlInput: {
    "aria-describedby": describedBy || undefined,
    ...(required && { "aria-required": true }),
  },
});
