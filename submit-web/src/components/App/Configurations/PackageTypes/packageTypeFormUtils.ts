import {
  PackageTypeAdminDetail,
  PackageTypeCreatePayload,
  PackageTypeLookups,
  PackageTypeSummary,
  PackageTypeUpdatePayload,
  PhaseLookup,
} from "@/models/PackageTypeAdmin";

export type ItemTypeFormEntry = {
  item_type_id: number;
  is_required: boolean;
};

export type PackageTypeFormValues = {
  package_type_name: string;
  package_type_title: string;
  ea_act_name: string;
  work_type_name: string;
  phase_name: string;
  end_phase_name: string;
  phase_label: string;
  approval_type: string;
  versioning_enabled: boolean;
  mandatory: boolean;
  success_message: string;
  item_types: ItemTypeFormEntry[];
};

export const emptyFormValues = (): PackageTypeFormValues => ({
  package_type_name: "",
  package_type_title: "",
  ea_act_name: "",
  work_type_name: "",
  phase_name: "",
  end_phase_name: "",
  phase_label: "",
  approval_type: "",
  versioning_enabled: true,
  mandatory: false,
  success_message: "",
  item_types: [],
});

export const valuesFromDetail = (
  detail: PackageTypeAdminDetail,
): PackageTypeFormValues => ({
  package_type_name: detail.name,
  package_type_title: detail.title ?? "",
  ea_act_name: detail.ea_act_name ?? "",
  work_type_name: detail.work_type_name ?? "",
  phase_name: detail.phase_name ?? "",
  // An end phase equal to the start phase is shown as "same as start".
  end_phase_name:
    detail.end_phase_name && detail.end_phase_name !== detail.phase_name
      ? detail.end_phase_name
      : "",
  phase_label: detail.phase_label ?? "",
  approval_type: detail.approval_type ?? "",
  versioning_enabled: detail.versioning_enabled,
  mandatory: detail.mandatory,
  success_message: detail.success_message ?? "",
  item_types: detail.item_types.map((item) => ({
    item_type_id: item.id,
    is_required: item.is_required,
  })),
});

const blankToNull = (value: string) => (value.trim() ? value.trim() : null);

export const buildCreatePayload = (
  values: PackageTypeFormValues,
): PackageTypeCreatePayload => ({
  package_type_name: values.package_type_name.trim(),
  package_type_title: values.package_type_title.trim(),
  ea_act_name: values.ea_act_name,
  work_type_name: values.work_type_name,
  phase_name: values.phase_name,
  ...(values.end_phase_name ? { end_phase_name: values.end_phase_name } : {}),
  phase_label: blankToNull(values.phase_label),
  mandatory: values.mandatory,
  approval_type: values.approval_type || null,
  versioning_enabled: values.versioning_enabled,
  success_message: blankToNull(values.success_message),
  item_types: values.item_types.map((entry) => ({
    id: entry.item_type_id,
    is_required: entry.is_required,
  })),
});

type UpdateOptions = Readonly<{
  /** Packages exist, so approval type, versioning and the phase range are not sent. */
  locked: boolean;
  /** Phase-less package types never send a phase range. */
  hasPhaseRange: boolean;
}>;

export const buildUpdatePayload = (
  values: PackageTypeFormValues,
  { locked, hasPhaseRange }: UpdateOptions,
): PackageTypeUpdatePayload => ({
  package_type_title: values.package_type_title.trim(),
  phase_label: blankToNull(values.phase_label),
  mandatory: values.mandatory,
  success_message: blankToNull(values.success_message),
  item_types: values.item_types.map((entry) => ({
    item_type_id: entry.item_type_id,
    is_required: entry.is_required,
  })),
  ...(locked
    ? {}
    : {
        approval_type: values.approval_type || null,
        versioning_enabled: values.versioning_enabled,
        ...(hasPhaseRange
          ? {
              ea_act_name: values.ea_act_name,
              work_type_name: values.work_type_name,
              phase_name: values.phase_name,
              end_phase_name: values.end_phase_name || values.phase_name,
            }
          : {}),
      }),
});

/** The existing package type that a new one would overwrite, if any. */
export const findDuplicate = (
  values: PackageTypeFormValues,
  existing: PackageTypeSummary[],
): PackageTypeSummary | undefined => {
  const name = values.package_type_name.trim();
  const end = values.end_phase_name || values.phase_name;
  return existing.find(
    (item) =>
      item.name === name &&
      item.ea_act_name === values.ea_act_name &&
      item.work_type_name === values.work_type_name &&
      item.phase_name === values.phase_name &&
      (item.end_phase_name ?? item.phase_name) === end,
  );
};

export const workTypesFor = (lookups: PackageTypeLookups | undefined, eaAct: string) =>
  lookups?.ea_acts.find((act) => act.name === eaAct)?.work_types ?? [];

export const phasesFor = (
  lookups: PackageTypeLookups | undefined,
  eaAct: string,
  workType: string,
): PhaseLookup[] =>
  workTypesFor(lookups, eaAct).find((item) => item.name === workType)?.phases ?? [];

/** Phases that can end a range starting at the given phase (not before it). */
export const endPhasesFor = (
  phases: PhaseLookup[],
  startLabel: string,
): PhaseLookup[] => {
  const start = phases.find((phase) => phase.label === startLabel);
  if (!start || start.sort_order === null) return phases;
  return phases.filter(
    (phase) => phase.sort_order === null || phase.sort_order >= (start.sort_order as number),
  );
};

/** Phases of a range that do not accept submissions, which hides the package type. */
export const disabledPhaseLabels = (
  phases: PhaseLookup[],
  startLabel: string,
  endLabel: string,
): string[] =>
  [startLabel, endLabel || startLabel]
    .filter((label, index, all) => label && all.indexOf(label) === index)
    .filter((label) => phases.find((phase) => phase.label === label)?.enable_submit === false);
