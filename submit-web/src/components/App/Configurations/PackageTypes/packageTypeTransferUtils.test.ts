import { describe, it, expect, vi, afterEach } from "vitest";
import { PackageTypeExport } from "@/models/PackageTypeAdmin";
import {
  describePhaseRange,
  downloadExport,
  exportFileName,
  parseExport,
} from "./packageTypeTransferUtils";

const file = (overrides: Partial<PackageTypeExport["package_type"]> = {}): PackageTypeExport => ({
  format: "epic-submit.package-type",
  version: 1,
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
      start_phase_name: "DPD Development (Proponent Time)",
      end_phase_name: "Readiness Decision",
    },
    item_types: [],
    ...overrides,
  },
});

describe("exportFileName", () => {
  it("names the file after the package type and its phase range", () => {
    expect(exportFileName(file())).toBe(
      "package-type-dpd-dpd-development-proponent-time-readiness-decision.json",
    );
  });

  it("uses the start phase once when the range is a single phase", () => {
    const single = file({
      phase_range: { ...file().package_type.phase_range!, end_phase_name: "DPD Development (Proponent Time)" },
    });

    expect(exportFileName(single)).toBe("package-type-dpd-dpd-development-proponent-time.json");
  });

  it("uses only the name without a phase range", () => {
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

  it.each([
    ["not json", "The file is not valid JSON."],
    ["[]", "The file is not a package type export."],
    ["null", "The file is not a package type export."],
    [JSON.stringify({ format: "other", version: 1, package_type: {} }), "The file is not a package type export."],
  ])("rejects %s", (text, error) => {
    expect(parseExport(text)).toEqual({ ok: false, error });
  });

  it("explains a version this environment cannot read", () => {
    const result = parseExport(JSON.stringify({ ...file(), version: 2 }));

    expect(result).toEqual({
      ok: false,
      error: "The file uses export version 2; this environment reads version 1.",
    });
  });
});

describe("describePhaseRange", () => {
  it("describes a range, a single phase and no phases", () => {
    const range = file().package_type.phase_range!;

    expect(describePhaseRange(range)).toBe(
      "EA Act (2018) / Assessment: DPD Development (Proponent Time) → Readiness Decision",
    );
    expect(describePhaseRange({ ...range, end_phase_name: null })).toBe(
      "EA Act (2018) / Assessment: DPD Development (Proponent Time)",
    );
    expect(describePhaseRange(null)).toBe("No phase range");
  });
});
