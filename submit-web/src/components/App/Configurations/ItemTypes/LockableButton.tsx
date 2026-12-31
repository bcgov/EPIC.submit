import { ReactNode } from "react";
import { Button, ButtonProps, Tooltip } from "@mui/material";
import { BCDesignTokens } from "epic.theme";

type LockableButtonProps = Readonly<{
  /** Why the action is unavailable. When set, the button looks disabled but stays focusable. */
  lockedReason?: string;
  onClick: () => void;
  variant?: ButtonProps["variant"];
  color?: ButtonProps["color"];
  children: ReactNode;
}>;

/**
 * A button that, when locked, keeps focus so keyboard users can read the reason in its tooltip.
 * The native disabled attribute would remove it from the tab order, so aria-disabled is used instead.
 */
export const LockableButton = ({
  lockedReason,
  onClick,
  variant = "outlined",
  color = "primary",
  children,
}: LockableButtonProps) => {
  if (!lockedReason) {
    return (
      <Button variant={variant} color={color} onClick={onClick}>
        {children}
      </Button>
    );
  }
  return (
    <Tooltip title={lockedReason} describeChild>
      <Button
        variant={variant}
        aria-disabled="true"
        disableRipple
        sx={{
          color: BCDesignTokens.typographyColorDisabled,
          borderColor: BCDesignTokens.surfaceColorBorderDefault,
          cursor: "default",
          "&:hover": {
            backgroundColor: "transparent",
            borderColor: BCDesignTokens.surfaceColorBorderDefault,
          },
        }}
      >
        {children}
      </Button>
    </Tooltip>
  );
};
