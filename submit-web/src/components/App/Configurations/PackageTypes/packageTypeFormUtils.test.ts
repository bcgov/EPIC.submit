import { describe, it, expect } from "vitest";
import { PackageTypePhase } from "@/models/Package";
import {
  AdminItemType,
  PackageTypeAdminDetail,
  PackageTypeLookups,
  PackageTypeSummary,
  PhaseLookup,
} from "@/models/PackageTypeAdmin";
import {
  PackageTypeFormValues,
  buildCreatePayload,
  buildUpdatePayload,
  disabledPhaseLabels,
  emptyFormValues,
  findDuplicate,
  orderedSelection,
  phaseRoles,
  phasesFor,
  roleOfPhase,
  valuesFromDetail,
  workTypesFor,
} from "./packageTypeFormUtils";

const phase = (id: number, label: string, sortOrder: number | null, enable = true): PhaseLookup => ({
  id,
  name: label,
  display_name: null,
  label,
  sort_order: sortOrder,
  enable_submit: enable,
  work_count: 0,
  package_type_count: 0,
});

const lookups: PackageTypeLookups = {
  approval_types: ["A", "B", "C"],
  item_types: [],
  ea_acts: [
    {
      name: "EA Act (2018)",
      work_types: [
        {
          name: "Assessment",
          phases: [
            phase(1, "DPD Development", 1),
            phase(2, "Readiness Decision", 2, false),
            phase(3, "Later", 3),
            phase(4, "Last", 4),
          ],
        },
      ],
    },
  ],
};

const itemType = (id: number, name: string): AdminItemType => ({
  id,
  name,
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: null,
  package_types: [],
  used_folders: [],
});

const packagePhase = (id: number, name: string, isStart: boolean, isEnd: boolean): PackageTypePhase => ({
  id,
  name,
  sort_order: id,
  enable_submit: true,
  is_start: isStart,
  is_end: isEnd,
});

const dpdPhases = [
  packagePhase(1, "DPD Development", true, false),
  packagePhase(2, "Readiness Decision", false, true),
];

const values = (overrides: Partial<PackageTypeFormValues> = {}): PackageTypeFormValues => ({
  ...emptyFormValues(),
  package_type_name: " DPD ",
  package_type_title: " Detailed Project Description ",
  ea_act_name: "EA Act (2018)",
  work_type_name: "Assessment",
  phase_names: ["DPD Development", "Readiness Decision"],
  phase_label: " Readiness Decision ",
  approval_type: "B",
  versioning_enabled: false,
  mandatory: true,
  success_message: " Thanks {{contact_email}} ",
  item_types: [
    { item_type_id: 10, is_required: true },
    { item_type_id: 11, is_required: false },
  ],
  ...overrides,
});

const detail = (overrides: Partial<PackageTypeAdminDetail> = {}): PackageTypeAdminDetail => ({
  id: 5,
  name: "DPD",
  title: "Detailed Project Description",
  ea_act_name: "EA Act (2018)",
  work_type_name: "Assessment",
  phases: dpdPhases,
  phase_label: "Readiness Decision",
  approval_type: "B",
  versioning_enabled: false,
  mandatory: true,
  success_message: "Thanks",
  package_count: 0,
  item_type_count: 1,
  locked: false,
  item_types: [{ ...itemType(10, "DPD"), is_required: true, sort_order: 1, in_use: false }],
  ...overrides,
});

describe("valuesFromDetail", () => {
  it("maps a package type into form values", () => {
    expect(valuesFromDetail(detail())).toEqual({
      package_type_name: "DPD",
      package_type_title: "Detailed Project Description",
      ea_act_name: "EA Act (2018)",
      work_type_name: "Assessment",
      phase_names: ["DPD Development", "Readiness Decision"],
      phase_label: "Readiness Decision",
      approval_type: "B",
      versioning_enabled: false,
      mandatory: true,
      success_message: "Thanks",
      item_types: [{ item_type_id: 10, is_required: true }],
    });
  });

  it("keeps the middle phases", () => {
    const result = valuesFromDetail(
      detail({
        phases: [
          packagePhase(1, "DPD Development", true, false),
          packagePhase(3, "Later", false, false),
          packagePhase(4, "Last", false, true),
        ],
      }),
    );

    expect(result.phase_names).toEqual(["DPD Development", "Later", "Last"]);
  });

  it("maps phase-less package types and nulls to empty values", () => {
    const result = valuesFromDetail(
      detail({
        ea_act_name: null,
        work_type_name: null,
        phases: [],
        phase_label: null,
        approval_type: null,
        success_message: null,
        title: null,
      }),
    );

    expect(result).toMatchObject({
      ea_act_name: "",
      phase_names: [],
      phase_label: "",
      approval_type: "",
      success_message: "",
      package_type_title: "",
    });
  });
});

describe("buildCreatePayload", () => {
  it("trims text, identifies item types by id and nulls blank values", () => {
    const payload = buildCreatePayload(values({ phase_label: "  ", success_message: "", approval_type: "" }));

    expect(payload).toEqual({
      package_type_name: "DPD",
      package_type_title: "Detailed Project Description",
      ea_act_name: "EA Act (2018)",
      work_type_name: "Assessment",
      phase_names: ["DPD Development", "Readiness Decision"],
      phase_label: null,
      mandatory: true,
      approval_type: null,
      versioning_enabled: false,
      success_message: null,
      item_types: [
        { id: 10, is_required: true },
        { id: 11, is_required: false },
      ],
    });
  });

  it("sends every selected phase, including middle phases", () => {
    const payload = buildCreatePayload(values({ phase_names: ["DPD Development", "Later", "Last"] }));

    expect(payload.phase_names).toEqual(["DPD Development", "Later", "Last"]);
  });
});

describe("buildUpdatePayload", () => {
  it("sends every editable field when nothing is locked", () => {
    expect(buildUpdatePayload(values(), { locked: false, hasPhaseRange: true })).toEqual({
      package_type_title: "Detailed Project Description",
      phase_label: "Readiness Decision",
      mandatory: true,
      success_message: "Thanks {{contact_email}}",
      item_types: [
        { item_type_id: 10, is_required: true },
        { item_type_id: 11, is_required: false },
      ],
      approval_type: "B",
      versioning_enabled: false,
      ea_act_name: "EA Act (2018)",
      work_type_name: "Assessment",
      phase_names: ["DPD Development", "Readiness Decision"],
    });
  });

  it("omits approval type, versioning and phases when packages exist", () => {
    const payload = buildUpdatePayload(values(), { locked: true, hasPhaseRange: true });

    expect(payload).not.toHaveProperty("approval_type");
    expect(payload).not.toHaveProperty("versioning_enabled");
    expect(payload).not.toHaveProperty("ea_act_name");
    expect(payload).not.toHaveProperty("phase_names");
    expect(payload.package_type_title).toBe("Detailed Project Description");
  });

  it("never sends phases for phase-less package types", () => {
    const payload = buildUpdatePayload(values(), { locked: false, hasPhaseRange: false });

    expect(payload).not.toHaveProperty("phase_names");
    expect(payload.approval_type).toBe("B");
  });
});

describe("findDuplicate", () => {
  const existing: PackageTypeSummary[] = [{ ...detail(), item_type_count: 1 } as PackageTypeSummary];

  it("finds a package type with the same name and phases", () => {
    expect(findDuplicate(values(), existing)?.id).toBe(5);
  });

  it("does not depend on the order of the phases", () => {
    expect(
      findDuplicate(values({ phase_names: ["Readiness Decision", "DPD Development"] }), existing)?.id,
    ).toBe(5);
  });

  it("does not match a different name or different phases", () => {
    expect(findDuplicate(values({ package_type_name: "IPD" }), existing)).toBeUndefined();
    expect(findDuplicate(values({ phase_names: ["DPD Development", "Later"] }), existing)).toBeUndefined();
    expect(
      findDuplicate(values({ phase_names: ["DPD Development", "Later", "Readiness Decision"] }), existing),
    ).toBeUndefined();
  });
});

describe("phase lookups", () => {
  it("returns work types and phases for the selection", () => {
    expect(workTypesFor(lookups, "EA Act (2018)").map((item) => item.name)).toEqual(["Assessment"]);
    expect(phasesFor(lookups, "EA Act (2018)", "Assessment")).toHaveLength(4);
    expect(workTypesFor(lookups, "Unknown")).toEqual([]);
    expect(phasesFor(undefined, "EA Act (2018)", "Assessment")).toEqual([]);
  });

  it("lists the selected phases that do not accept submissions", () => {
    const phases = phasesFor(lookups, "EA Act (2018)", "Assessment");

    expect(disabledPhaseLabels(phases, ["DPD Development", "Readiness Decision"])).toEqual(["Readiness Decision"]);
    expect(disabledPhaseLabels(phases, ["DPD Development", "Later"])).toEqual([]);
    expect(disabledPhaseLabels(phases, [])).toEqual([]);
  });
});

describe("phase roles", () => {
  const phases = phasesFor(lookups, "EA Act (2018)", "Assessment");

  it("marks the earliest selected phase as the start and the latest as the end", () => {
    const roles = phaseRoles(phases, ["Last", "DPD Development", "Later"]);

    expect(roles.get("DPD Development")).toBe("start");
    expect(roles.get("Later")).toBe("middle");
    expect(roles.get("Last")).toBe("end");
    expect(roles.has("Readiness Decision")).toBe(false);
  });

  it("marks a single selected phase as both start and end", () => {
    expect(phaseRoles(phases, ["Later"]).get("Later")).toBe("start-end");
  });

  it("gives two phases a start and an end and no middle", () => {
    const roles = phaseRoles(phases, ["DPD Development", "Last"]);

    expect([...roles.values()]).toEqual(["start", "end"]);
  });

  it("has no roles when nothing is selected", () => {
    expect(phaseRoles(phases, []).size).toBe(0);
  });

  it("keeps the selection in workflow order", () => {
    expect(orderedSelection(phases, ["Last", "DPD Development", "Later"])).toEqual([
      "DPD Development",
      "Later",
      "Last",
    ]);
  });

  it("reads the role of a saved phase from its flags", () => {
    expect(roleOfPhase(packagePhase(1, "A", true, false))).toBe("start");
    expect(roleOfPhase(packagePhase(2, "B", false, false))).toBe("middle");
    expect(roleOfPhase(packagePhase(3, "C", false, true))).toBe("end");
    expect(roleOfPhase(packagePhase(4, "D", true, true))).toBe("start-end");
  });
});
