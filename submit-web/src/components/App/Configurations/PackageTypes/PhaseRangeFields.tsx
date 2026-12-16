import {
  Alert,
  Box,
  Checkbox,
  FormControlLabel,
  Stack,
  Typography,
} from "@mui/material";
import { useFormContext, useWatch } from "react-hook-form";
import { BCDesignTokens } from "epic.theme";
import ControlledSelect from "@/components/Shared/ControlledFormFields/ControlledSelect";
import { StatusChip } from "@/components/Shared/StatusChip";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { PackageTypeLookups } from "@/models/PackageTypeAdmin";
import { ConfigField } from "../ConfigField";
import { selectSlotProps } from "../configFieldUtils";
import {
  PHASE_ROLE_LABELS,
  PHASE_ROLE_THEMES,
  PackageTypeFormValues,
  disabledPhaseLabels,
  orderedSelection,
  phaseRoles,
  phasesFor,
  workTypesFor,
} from "./packageTypeFormUtils";

type PhaseRangeFieldsProps = Readonly<{
  lookups: PackageTypeLookups | undefined;
  /** Packages exist, so the phases are fixed. */
  disabled: boolean;
}>;

// 36px between fields; no BC Design token has this value.
const FIELD_SPACING = 4.5;

export const PhaseRangeFields = ({ lookups, disabled }: PhaseRangeFieldsProps) => {
  const { control, setValue } = useFormContext<PackageTypeFormValues>();
  const [eaAct, workType, selectedNames] = useWatch({
    control,
    name: ["ea_act_name", "work_type_name", "phase_names"],
  });
  const phases = phasesFor(lookups, eaAct, workType);
  const toOption = (label: string) => ({ value: label, label });
  const roles = phaseRoles(phases, selectedNames);
  const hiddenPhases = disabledPhaseLabels(phases, selectedNames);
  const startLabel = phases.find((phase) => roles.get(phase.label)?.startsWith("start"))?.label;
  const endLabel = phases.find((phase) => roles.get(phase.label)?.endsWith("end"))?.label;

  const resetPhases = () => setValue("phase_names", [], { shouldDirty: true });
  const togglePhase = (label: string, checked: boolean) => {
    const next = checked ? [...selectedNames, label] : selectedNames.filter((name) => name !== label);
    setValue("phase_names", orderedSelection(phases, next), { shouldDirty: true, shouldValidate: true });
  };

  return (
    <Box>
      <BarBlueTitle title="Phases" />
      <Typography variant="body2" sx={{ mt: 1, mb: 2, color: BCDesignTokens.typographyColorSecondary }}>
        The package type is offered while a work is in any of the selected phases.
      </Typography>
      {hiddenPhases.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Submissions are off for {hiddenPhases.join(" and ")}, so proponents won't see this package type
          there yet. Turn them on in the Phases tab once the package type is ready.
        </Alert>
      )}
      <Stack spacing={FIELD_SPACING}>
        <ConfigField name="ea_act_name" label="EA Act">
          {(field) => (
            <ControlledSelect
              name="ea_act_name"
              options={(lookups?.ea_acts ?? []).map((act) => toOption(act.name))}
              onChange={() => {
                setValue("work_type_name", "");
                resetPhases();
              }}
              clearable={false}
              helperText=""
              disabled={disabled}
              slotProps={selectSlotProps(field)}
              fullWidth
            />
          )}
        </ConfigField>
        <ConfigField name="work_type_name" label="Work type">
          {(field) => (
            <ControlledSelect
              name="work_type_name"
              options={workTypesFor(lookups, eaAct).map((item) => toOption(item.name))}
              onChange={resetPhases}
              clearable={false}
              helperText=""
              disabled={disabled || !eaAct}
              slotProps={selectSlotProps(field)}
              fullWidth
            />
          )}
        </ConfigField>
        <ConfigField
          name="phase_names"
          label="Phases"
          helperText="Select every phase in which this package type can be submitted. The earliest selected phase is the start phase and the latest is the end phase. Phases in between are middle phases."
        >
          {(field) => (
            <Box
              role="group"
              aria-labelledby={field.labelId}
              aria-describedby={field.describedBy || undefined}
            >
              {phases.length === 0 && (
                <Typography variant="body2" sx={{ color: BCDesignTokens.typographyColorSecondary }}>
                  {workType ? "This work type has no phases." : "Select a work type to see its phases."}
                </Typography>
              )}
              <Stack spacing={0.5}>
                {phases.map((phase) => {
                  const role = roles.get(phase.label);
                  return (
                    <Stack
                      key={phase.id}
                      direction="row"
                      spacing={1}
                      sx={{ alignItems: "center", minHeight: 40 }}
                    >
                      <FormControlLabel
                        sx={{ mr: 0 }}
                        control={
                          <Checkbox
                            checked={Boolean(role)}
                            disabled={disabled}
                            onChange={(event) => togglePhase(phase.label, event.target.checked)}
                          />
                        }
                        label={phase.label}
                      />
                      {role && <StatusChip label={PHASE_ROLE_LABELS[role]} theme={PHASE_ROLE_THEMES[role]} />}
                      {phase.enable_submit === false && (
                        <StatusChip label="Submissions off" theme="warning" />
                      )}
                    </Stack>
                  );
                })}
              </Stack>
              {startLabel && endLabel && (
                <Typography
                  variant="body2"
                  aria-live="polite"
                  sx={{ mt: 2, color: BCDesignTokens.typographyColorSecondary }}
                >
                  Start phase: <strong>{startLabel}</strong>. End phase: <strong>{endLabel}</strong>.
                </Typography>
              )}
            </Box>
          )}
        </ConfigField>
      </Stack>
    </Box>
  );
};
