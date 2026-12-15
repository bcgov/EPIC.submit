import { ConfigFieldControlProps } from "./ConfigField";

/** slotProps for a ControlledSelect inside a ConfigField, so the label and helper describe the select. */
export const selectSlotProps = ({ labelId, describedBy }: ConfigFieldControlProps) => ({
  select: {
    labelId,
    SelectDisplayProps: { "aria-describedby": describedBy || undefined },
  },
});

/** slotProps for a ControlledTextField inside a ConfigField. */
export const textSlotProps = ({ describedBy }: ConfigFieldControlProps) => ({
  htmlInput: { "aria-describedby": describedBy || undefined },
});
