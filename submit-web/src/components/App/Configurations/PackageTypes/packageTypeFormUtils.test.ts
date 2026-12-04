import { describe, it, expect } from "vitest";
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
  endPhasesFor,
  findDuplicate,
  phasesFor,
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
          phases: [phase(1, "DPD Development", 1), phase(2, "Readiness Decision", 2, false), phase(3, "Later", 3)],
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

const values = (overrides: Partial<PackageTypeFormValues> = {}): PackageTypeFormValues => ({
  ...emptyFormValues(),
  package_type_name: " DPD ",
  package_type_title: " Detailed Project Description ",
  ea_act_name: "EA Act (2018)",
  work_type_name: "Assessment",
  phase_name: "DPD Development",
  end_phase_name: "Readiness Decision",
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
  phase_name: "DPD Development",
  end_phase_name: "Readiness Decision",
  start_phase_id: 1,
  end_phase_id: 2,
  start_phase_enable_submit: true,
  end_phase_enable_submit: true,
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
      phase_name: "DPD Development",
      end_phase_name: "Readiness Decision",
      phase_label: "Readiness Decision",
      approval_type: "B",
      versioning_enabled: false,
      mandatory: true,
      success_message: "Thanks",
      item_types: [{ item_type_id: 10, is_required: true }],
    });
  });

  it("shows an end phase equal to the start phase as blank", () => {
    expect(valuesFromDetail(detail({ end_phase_name: "DPD Development" })).end_phase_name).toBe("");
  });

  it("maps phase-less package types and nulls to empty strings", () => {
    const result = valuesFromDetail(
      detail({
        ea_act_name: null,
        work_type_name: null,
        phase_name: null,
        end_phase_name: null,
        phase_label: null,
        approval_type: null,
        success_message: null,
        title: null,
      }),
    );

    expect(result).toMatchObject({
      ea_act_name: "",
      phase_name: "",
      end_phase_name: "",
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
      phase_name: "DPD Development",
      end_phase_name: "Readiness Decision",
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

  it("omits the end phase when it is blank", () => {
    expect(buildCreatePayload(values({ end_phase_name: "" }))).not.toHaveProperty("end_phase_name");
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
      phase_name: "DPD Development",
      end_phase_name: "Readiness Decision",
    });
  });

  it("omits approval type, versioning and phases when packages exist", () => {
    const payload = buildUpdatePayload(values(), { locked: true, hasPhaseRange: true });

    expect(payload).not.toHaveProperty("approval_type");
    expect(payload).not.toHaveProperty("versioning_enabled");
    expect(payload).not.toHaveProperty("ea_act_name");
    expect(payload.package_type_title).toBe("Detailed Project Description");
  });

  it("never sends phases for phase-less package types", () => {
    const payload = buildUpdatePayload(values(), { locked: false, hasPhaseRange: false });

    expect(payload).not.toHaveProperty("phase_name");
    expect(payload.approval_type).toBe("B");
  });

  it("uses the start phase as the end phase when the end is blank", () => {
    const payload = buildUpdatePayload(values({ end_phase_name: "" }), { locked: false, hasPhaseRange: true });

    expect(payload.end_phase_name).toBe("DPD Development");
  });
});


describe("findDuplicate", () => {
  const existing: PackageTypeSummary[] = [
    {
      ...detail(),
      item_type_count: 1,
    } as PackageTypeSummary,
  ];

  it("finds a package type with the same name and phase range", () => {
    expect(findDuplicate(values(), existing)?.id).toBe(5);
  });

  it("treats a blank end phase as the start phase", () => {
    const single = [{ ...existing[0], end_phase_name: "DPD Development" }];

    expect(findDuplicate(values({ end_phase_name: "" }), single)?.id).toBe(5);
  });

  it("does not match a different name or range", () => {
    expect(findDuplicate(values({ package_type_name: "IPD" }), existing)).toBeUndefined();
    expect(findDuplicate(values({ end_phase_name: "Later" }), existing)).toBeUndefined();
  });
});

describe("phase lookups", () => {
  it("returns work types and phases for the selection", () => {
    expect(workTypesFor(lookups, "EA Act (2018)").map((item) => item.name)).toEqual(["Assessment"]);
    expect(phasesFor(lookups, "EA Act (2018)", "Assessment")).toHaveLength(3);
    expect(workTypesFor(lookups, "Unknown")).toEqual([]);
    expect(phasesFor(undefined, "EA Act (2018)", "Assessment")).toEqual([]);
  });

  it("offers only phases that do not precede the start phase as the end", () => {
    const phases = phasesFor(lookups, "EA Act (2018)", "Assessment");

    expect(endPhasesFor(phases, "Readiness Decision").map((item) => item.label)).toEqual([
      "Readiness Decision",
      "Later",
    ]);
    expect(endPhasesFor(phases, "").length).toBe(3);
  });

  it("lists the phases of a range that do not accept submissions", () => {
    const phases = phasesFor(lookups, "EA Act (2018)", "Assessment");

    expect(disabledPhaseLabels(phases, "DPD Development", "Readiness Decision")).toEqual(["Readiness Decision"]);
    expect(disabledPhaseLabels(phases, "DPD Development", "")).toEqual([]);
    expect(disabledPhaseLabels(phases, "Readiness Decision", "")).toEqual(["Readiness Decision"]);
  });
});
