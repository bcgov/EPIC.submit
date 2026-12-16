import { describe, it, expect, vi, afterEach } from "vitest";
import { PackageTypeExport } from "@/models/PackageTypeAdmin";
import {
  describePhaseRange,
  downloadExport,
  exportFileName,
  parseExport,
  phaseNamesOf,
} from "./packageTypeTransferUtils";

const file = (overrides: Partial<PackageTypeExport["package_type"]> = {}): PackageTypeExport => ({
  format: "epic-submit.package-type",
  version: 2,
  package_type: {
    name: "DPD",
    title: "Detailed Project Description",
    phase_label: null,
    approval_type: "B",
    versioning_enabled: false,
    mandatory: true,
    success_message: null,
    phase_range: {
      ea_act_name: "EA Act (2018)",
      work_type_name: "Assessment",
      phase_names: ["DPD Development (Proponent Time)", "Review", "Readiness Decision"],
    },
    item_types: [],
    ...overrides,
  },
});

const versionOneRange = {
  ea_act_name: "EA Act (2018)",
  work_type_name: "Assessment",
  start_phase_name: "DPD Development (Proponent Time)",
  end_phase_name: "Readiness Decision",
};

describe("phaseNamesOf", () => {
  it("returns the listed phases of a version 2 range", () => {
    expect(phaseNamesOf(file().package_type.phase_range!)).toEqual([
      "DPD Development (Proponent Time)",
      "Review",
      "Readiness Decision",
    ]);
  });

  it("reads a version 1 range as its start and end phase", () => {
    expect(phaseNamesOf(versionOneRange)).toEqual(["DPD Development (Proponent Time)", "Readiness Decision"]);
  });

  it("reads a version 1 range without a distinct end phase as one phase", () => {
    expect(phaseNamesOf({ ...versionOneRange, end_phase_name: null })).toEqual(["DPD Development (Proponent Time)"]);
    expect(phaseNamesOf({ ...versionOneRange, end_phase_name: "DPD Development (Proponent Time)" })).toEqual([
      "DPD Development (Proponent Time)",
    ]);
  });
});

describe("exportFileName", () => {
  it("names the file after the package type and its first and last phase", () => {
    expect(exportFileName(file())).toBe(
      "package-type-dpd-dpd-development-proponent-time-readiness-decision.json",
    );
  });

  it("uses the phase once when the package type has a single phase", () => {
    const single = file({
      phase_range: { ...file().package_type.phase_range!, phase_names: ["DPD Development (Proponent Time)"] },
    });

    expect(exportFileName(single)).toBe("package-type-dpd-dpd-development-proponent-time.json");
  });

  it("names a version 1 file by its start and end phase", () => {
    expect(exportFileName(file({ phase_range: versionOneRange }))).toBe(
      "package-type-dpd-dpd-development-proponent-time-readiness-decision.json",
    );
  });

  it("uses only the name without phases", () => {
    expect(exportFileName(file({ name: "Management Plan", phase_range: null }))).toBe(
      "package-type-management-plan.json",
    );
  });
});

describe("downloadExport", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("saves the export as a formatted JSON file", async () => {
    const createObjectURL = vi.fn((blob: Blob) => (blob ? "blob:export" : ""));
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    downloadExport(file());

    const blob = createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe("application/json");
    expect(JSON.parse(await blob.text())).toEqual(file());
    const link = click.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(link.download).toBe("package-type-dpd-dpd-development-proponent-time-readiness-decision.json");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:export");
  });
});

describe("parseExport", () => {
  it("accepts a package type export", () => {
    expect(parseExport(JSON.stringify(file()))).toEqual({ ok: true, file: file() });
  });

  it("accepts an export made before middle phases existed", () => {
    const older = { ...file({ phase_range: versionOneRange }), version: 1 };

    expect(parseExport(JSON.stringify(older))).toEqual({ ok: true, file: older });
  });

  it.each([
    ["not json", "The file is not valid JSON."],
    ["[]", "The file is not a package type export."],
    ["null", "The file is not a package type export."],
    [JSON.stringify({ format: "other", version: 2, package_type: {} }), "The file is not a package type export."],
  ])("rejects %s", (text, error) => {
    expect(parseExport(text)).toEqual({ ok: false, error });
  });

  it("explains a version this environment cannot read", () => {
    const result = parseExport(JSON.stringify({ ...file(), version: 3 }));

    expect(result).toEqual({
      ok: false,
      error: "The file uses export version 3; this environment reads versions 1 and 2.",
    });
  });
});

describe("describePhaseRange", () => {
  it("describes several phases, a single phase and no phases", () => {
    const range = file().package_type.phase_range!;

    expect(describePhaseRange(range)).toBe(
      "EA Act (2018) / Assessment: DPD Development (Proponent Time) → Review → Readiness Decision",
    );
    expect(describePhaseRange({ ...range, phase_names: ["DPD Development (Proponent Time)"] })).toBe(
      "EA Act (2018) / Assessment: DPD Development (Proponent Time)",
    );
    expect(describePhaseRange(null)).toBe("No phases");
  });

  it("describes a version 1 range", () => {
    expect(describePhaseRange(versionOneRange)).toBe(
      "EA Act (2018) / Assessment: DPD Development (Proponent Time) → Readiness Decision",
    );
  });
});
