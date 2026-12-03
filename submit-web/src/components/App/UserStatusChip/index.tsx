import { Tooltip } from "@mui/material";
import { StatusChip, StatusChipTheme } from "@/components/Shared/StatusChip";

type StyleProps = {
  theme: StatusChipTheme;
  label: string;
};

export type UserPackageStatus = "ACTIVE" | "PENDING" | "REJECTED" | "REVOKED" | "INACTIVE" | "ACCESS_REVOKED";

const statusStyles: Record<UserPackageStatus, StyleProps> = {
  ACTIVE: {
    theme: "success",
    label: "Active User",
  },
  PENDING: {
    theme: "purple",
    label: "Invited",
  },
  REVOKED: {
    theme: "danger",
    label: "Revoked",
  },
  ACCESS_REVOKED: {
    theme: "danger",
    label: "Access Revoked",
  },
  REJECTED: {
    theme: "danger",
    label: "Rejected",
  },
  INACTIVE: {
    theme: "warning",
    label: "Inactive User",
  },
};

export const INACTIVE_USER_TOOLTIP =
  "This user hasn’t logged in EPIC.submit in over 6 months. Their account is still active and can be deactivated, if required, in the View/Edit User Access page.";

type UserStatusChipProps = Readonly<{
  status: UserPackageStatus;
  label?: string | null;
}>;
export default function UserStatusChip({ status, label }: UserStatusChipProps) {
  const style = statusStyles[status];

  if (!style) {
    return null;
  }

  const chip = (
    <StatusChip
      theme={style.theme}
      label={label || style.label}
    />
  );

  if (status === "INACTIVE") {
    return (
      <Tooltip title={INACTIVE_USER_TOOLTIP} arrow>
        <span>{chip}</span>
      </Tooltip>
    );
  }

  return chip;
}
