import { PackageTypePhase } from "@/models/Package";
import type { StatusChipTheme } from "@/components/Shared/StatusChip";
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
  /** Names of every phase the package type can be submitted in. */
  phase_names: string[];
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
  phase_names: [],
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
  phase_names: detail.phases.map((phase) => phase.name),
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
  phase_names: values.phase_names,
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
  /** Packages exist, so approval type, versioning and the phases are not sent. */
  locked: boolean;
  /** Phase-less package types never send phases. */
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
              phase_names: values.phase_names,
            }
          : {}),
      }),
});

const sameNames = (first: string[], second: string[]) =>
  first.length === second.length && first.every((name) => second.includes(name));

/** The existing package type that a new one would overwrite, if any. */
export const findDuplicate = (
  values: PackageTypeFormValues,
  existing: PackageTypeSummary[],
): PackageTypeSummary | undefined => {
  const name = values.package_type_name.trim();
  return existing.find(
    (item) =>
      item.name === name &&
      item.ea_act_name === values.ea_act_name &&
      item.work_type_name === values.work_type_name &&
      sameNames(
        item.phases.map((phase) => phase.name),
        values.phase_names,
      ),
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

/** What a selected phase is for the package type. */
export type PhaseRole = "start" | "middle" | "end" | "start-end";

export const PHASE_ROLE_LABELS: Record<PhaseRole, string> = {
  start: "Start",
  middle: "Middle",
  end: "End",
  "start-end": "Start and end",
};

export const PHASE_ROLE_THEMES: Record<PhaseRole, StatusChipTheme> = {
  start: "success",
  middle: "neutral",
  end: "info",
  "start-end": "purple",
};

/** The role of a phase the package type is already mapped to. */
export const roleOfPhase = (phase: PackageTypePhase): PhaseRole => {
  if (phase.is_start && phase.is_end) return "start-end";
  if (phase.is_start) return "start";
  return phase.is_end ? "end" : "middle";
};

/**
 * The role of each selected phase. The earliest selected phase is the start and the latest is the end,
 * judged by the workflow order of `phases`; a single phase is both. Phases that are not selected have no role.
 */
export const phaseRoles = (
  phases: PhaseLookup[],
  selectedNames: string[],
): Map<string, PhaseRole> => {
  const selected = phases.filter((phase) => selectedNames.includes(phase.label));
  return new Map(
    selected.map((phase, index): [string, PhaseRole] => {
      const isStart = index === 0;
      const isEnd = index === selected.length - 1;
      if (isStart && isEnd) return [phase.label, "start-end"];
      if (isStart) return [phase.label, "start"];
      return [phase.label, isEnd ? "end" : "middle"];
    }),
  );
};

/** The selected names in workflow order, so the form never depends on the order boxes were ticked in. */
export const orderedSelection = (
  phases: PhaseLookup[],
  selectedNames: string[],
): string[] =>
  phases.filter((phase) => selectedNames.includes(phase.label)).map((phase) => phase.label);

/** Selected phases that do not accept submissions, which hides the package type there. */
export const disabledPhaseLabels = (
  phases: PhaseLookup[],
  selectedNames: string[],
): string[] =>
  phases
    .filter((phase) => selectedNames.includes(phase.label) && phase.enable_submit === false)
    .map((phase) => phase.label);
