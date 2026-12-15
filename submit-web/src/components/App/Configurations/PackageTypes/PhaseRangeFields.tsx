import { Alert, Box, Stack, Typography } from "@mui/material";
import { useFormContext, useWatch } from "react-hook-form";
import { BCDesignTokens } from "epic.theme";
import ControlledSelect from "@/components/Shared/ControlledFormFields/ControlledSelect";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { PackageTypeLookups } from "@/models/PackageTypeAdmin";
import { ConfigField } from "../ConfigField";
import { selectSlotProps } from "../configFieldUtils";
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
// 36px between fields; no BC Design token has this value.
const FIELD_SPACING = 4.5;

export const PhaseRangeFields = ({ lookups, disabled }: PhaseRangeFieldsProps) => {
  const { control, setValue } = useFormContext<PackageTypeFormValues>();
  const [eaAct, workType, phaseName, endPhaseName] = useWatch({
    control,
    name: ["ea_act_name", "work_type_name", "phase_name", "end_phase_name"],
  });
  const phases = phasesFor(lookups, eaAct, workType);
  const toOption = (label: string) => ({ value: label, label });
  const hiddenPhases = disabledPhaseLabels(phases, phaseName, endPhaseName);
  const resetFrom = (...fields: (keyof PackageTypeFormValues)[]) =>
    fields.forEach((field) => setValue(field, "" as never));

  return (
    <Box>
      <BarBlueTitle title="Phase range" />
      <Typography variant="body2" sx={{ mt: 1, mb: 2, color: BCDesignTokens.typographyColorSecondary }}>
        The package type is offered while a work is in the start phase or in the end phase.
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
              onChange={() => resetFrom("work_type_name", "phase_name", "end_phase_name")}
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
              onChange={() => resetFrom("phase_name", "end_phase_name")}
              clearable={false}
              helperText=""
              disabled={disabled || !eaAct}
              slotProps={selectSlotProps(field)}
              fullWidth
            />
          )}
        </ConfigField>
        <ConfigField name="phase_name" label="Start phase">
          {(field) => (
            <ControlledSelect
              name="phase_name"
              options={phases.map((phase) => toOption(phase.label))}
              onChange={() => resetFrom("end_phase_name")}
              clearable={false}
              helperText=""
              disabled={disabled || !workType}
              slotProps={selectSlotProps(field)}
              fullWidth
            />
          )}
        </ConfigField>
        <ConfigField name="end_phase_name" label="End phase">
          {(field) => (
            <ControlledSelect
              name="end_phase_name"
              options={[
                { value: SAME_AS_START, label: "Same as the start phase" },
                ...endPhasesFor(phases, phaseName).map((phase) => toOption(phase.label)),
              ]}
              clearable={false}
              placeholder="Same as the start phase"
              helperText=""
              disabled={disabled || !phaseName}
              slotProps={selectSlotProps(field)}
              fullWidth
            />
          )}
        </ConfigField>
      </Stack>
    </Box>
  );
};