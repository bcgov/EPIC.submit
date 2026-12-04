import { useState } from "react";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { useFormContext, useWatch } from "react-hook-form";
import { BCDesignTokens } from "epic.theme";
import ControlledSelect from "@/components/Shared/ControlledFormFields/ControlledSelect";
import { PhaseLookup, PackageTypeLookups } from "@/models/PackageTypeAdmin";
import { PhaseSubmitDialog } from "../Phases/PhaseSubmitDialog";
import {
  PackageTypeFormValues,
  disabledPhaseLabels,
  endPhasesFor,
  phasesFor,
  workTypesFor,
} from "./packageTypeFormUtils";

type PhaseRangeFieldsProps = Readonly<{
  lookups: PackageTypeLookups | undefined;
  /** Packages exist, so the range is fixed. */
  disabled: boolean;
}>;

const SAME_AS_START = "";

export const PhaseRangeFields = ({ lookups, disabled }: PhaseRangeFieldsProps) => {
  const { control, setValue } = useFormContext<PackageTypeFormValues>();
  const [eaAct, workType, phaseName, endPhaseName] = useWatch({
    control,
    name: ["ea_act_name", "work_type_name", "phase_name", "end_phase_name"],
  });
  const [enabling, setEnabling] = useState<PhaseLookup | null>(null);

  const phases = phasesFor(lookups, eaAct, workType);
  const toOption = (label: string) => ({ value: label, label });
  const hiddenPhases = disabledPhaseLabels(phases, phaseName, endPhaseName);

  const resetFrom = (...fields: (keyof PackageTypeFormValues)[]) =>
    fields.forEach((field) => setValue(field, "" as never));

  return (
    <Box>
      <Typography variant="h6" sx={{ mb: 0.5 }}>
        Phase range
      </Typography>
      <Typography variant="body2" sx={{ mb: 2, color: BCDesignTokens.typographyColorPlaceholder }}>
        The package type is offered while a work is in the start phase or in the end phase.
      </Typography>
      {hiddenPhases.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {hiddenPhases.join(", ")} {hiddenPhases.length === 1 ? "does" : "do"} not accept submissions, so the
          package type is not offered there until submissions are enabled for the phase.
          <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap", rowGap: 1 }}>
            {hiddenPhases.map((label) => {
              const phase = phases.find((item) => item.label === label);
              return phase ? (
                <Button key={phase.id} size="small" variant="outlined" onClick={() => setEnabling(phase)}>
                  Enable submissions for {label}
                </Button>
              ) : null;
            })}
          </Stack>
        </Alert>
      )}
      <Stack spacing={1}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <ControlledSelect
            name="ea_act_name"
            label="EA Act"
            options={(lookups?.ea_acts ?? []).map((act) => toOption(act.name))}
            onChange={() => resetFrom("work_type_name", "phase_name", "end_phase_name")}
            clearable={false}
            disabled={disabled}
            fullWidth
          />
          <ControlledSelect
            name="work_type_name"
            label="Work type"
            options={workTypesFor(lookups, eaAct).map((item) => toOption(item.name))}
            onChange={() => resetFrom("phase_name", "end_phase_name")}
            clearable={false}
            disabled={disabled || !eaAct}
            fullWidth
          />
        </Stack>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
          <ControlledSelect
            name="phase_name"
            label="Start phase"
            options={phases.map((phase) => toOption(phase.label))}
            onChange={() => resetFrom("end_phase_name")}
            clearable={false}
            disabled={disabled || !workType}
            fullWidth
          />
          <ControlledSelect
            name="end_phase_name"
            label="End phase"
            options={[
              { value: SAME_AS_START, label: "Same as the start phase" },
              ...endPhasesFor(phases, phaseName).map((phase) => toOption(phase.label)),
            ]}
            clearable={false}
            placeholder="Same as the start phase"
            disabled={disabled || !phaseName}
            fullWidth
          />
        </Stack>
      </Stack>
      {enabling && (
        <PhaseSubmitDialog open phase={enabling} enable onClose={() => setEnabling(null)} />
      )}
    </Box>
  );
};
