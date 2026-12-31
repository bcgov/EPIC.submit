import { Chip } from "@mui/material";
import { BCDesignTokens } from "epic.theme";

/** Blue count badge shown beside a project section's group heading. */
export const CountBadge = ({ count }: { count: number | null }) => (
  <Chip
    label={count ?? "–"}
    size="small"
    sx={{
      backgroundColor: BCDesignTokens.themeBlue20,
      border: `1px solid ${BCDesignTokens.themePrimaryBlue}`,
      borderRadius: "10px",
      fontWeight: 600,
      height: "22px",
    }}
  />
);

export default CountBadge;
