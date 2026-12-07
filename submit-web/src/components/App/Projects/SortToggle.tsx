import { Box, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { SortMode } from "./sortRows";

type SortToggleProps = {
  ariaLabel: string;
  dateLabel: string;
  value: SortMode;
  onChange: (value: SortMode) => void;
};

/**
 * Small, quiet "Sort by" toggle. The selected option borrows the condition
 * badge look so it does not read as a status badge or a primary action.
 */
export const SortToggle = ({
  ariaLabel,
  dateLabel,
  value,
  onChange,
}: SortToggleProps) => (
  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
    <Typography sx={{ fontSize: "12px" }}>Sort by:</Typography>
    <ToggleButtonGroup
      exclusive
      size="small"
      value={value}
      aria-label={ariaLabel}
      onChange={(_, next: SortMode | null) => next && onChange(next)}
      sx={{
        gap: 0.5,
        "& .MuiToggleButton-root": {
          border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
          borderRadius: "4px !important",
          color: BCDesignTokens.typographyColorPrimary,
          fontSize: "12px",
          lineHeight: 1.5,
          px: 1,
          py: 0,
          textTransform: "none",
        },
        "& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover":
          {
            backgroundColor: BCDesignTokens.themeBlue10,
            border: `1px solid ${BCDesignTokens.themeBlue100}`,
            color: BCDesignTokens.themeBlue100,
            fontWeight: "bold",
          },
      }}
    >
      <ToggleButton value="condition">Condition #</ToggleButton>
      <ToggleButton value="date">{dateLabel}</ToggleButton>
    </ToggleButtonGroup>
  </Box>
);
