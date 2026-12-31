import { Stack, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { StatusChip } from "@/components/Shared/StatusChip";
import { PackageTypePhase } from "@/models/Package";
import {
  PHASE_ROLE_LABELS,
  PHASE_ROLE_THEMES,
  roleOfPhase,
} from "./packageTypeFormUtils";

type PhaseSummaryProps = Readonly<{
  /** The package type's phases in workflow order. */
  phases: PackageTypePhase[];
}>;

/** The phases of a package type in order, marking which is the start and which is the end. */
export const PhaseSummary = ({ phases }: PhaseSummaryProps) => {
  if (phases.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: BCDesignTokens.typographyColorSecondary }}>
        No phases
      </Typography>
    );
  }
  return (
    <Stack component="ol" spacing={0.5} sx={{ m: 0, p: 0, listStyle: "none" }}>
      {phases.map((phase) => {
        const role = roleOfPhase(phase);
        return (
          <Stack
            key={phase.id}
            component="li"
            direction="row"
            spacing={1}
            sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}
          >
            <span>{phase.name}</span>
            {role !== "middle" && (
              <StatusChip label={PHASE_ROLE_LABELS[role]} theme={PHASE_ROLE_THEMES[role]} />
            )}
          </Stack>
        );
      })}
    </Stack>
  );
};
