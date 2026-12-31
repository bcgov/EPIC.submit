import { describe, expect, it } from "vitest";
import {
  buildWorkPhaseOptions,
  nonWorkPhaseKey,
  workPhaseLabelKey,
} from "./workPhaseOptions";
import { DocumentWorkPhase } from "@/models/DocumentWorkPhase";
import { NonWorkPackageMap } from "@/models/NonWorkPackageMap";

const workPhase = (
  work_id: number,
  work_title: string | null,
  phase: string,
): DocumentWorkPhase => ({ work_id, work_title, phase });

const managementPlan: NonWorkPackageMap = {
  id: 1,
  code: "MANAGEMENT_PLAN",
  work_label: "Management Plan & Related Documents",
  phase_label: "Post Decision",
  sort_order: 1,
};

const report: NonWorkPackageMap = {
  id: 2,
  code: "REPORT",
  work_label: "Reports & Recurring Submissions",
  phase_label: "Post Decision",
  sort_order: 2,
};

describe("key helpers", () => {
  it("builds the work and phase label key", () => {
    expect(workPhaseLabelKey(7, "Pre-EA/Early Engagement")).toBe(
      "work_phase:7:Pre-EA/Early Engagement",
    );
  });

  it("builds the non-work key", () => {
    expect(nonWorkPhaseKey("REPORT")).toBe("non_work:REPORT");
  });
});

describe("buildWorkPhaseOptions", () => {
  it("labels a work option as work, submitted for, phase label", () => {
    const options = buildWorkPhaseOptions([
      workPhase(7, "EA Work", "Pre-EA/Early Engagement"),
    ]);

    expect(options).toEqual([
      {
        value: "work_phase:7:Pre-EA/Early Engagement",
        label: "EA Work - Submitted for - Pre-EA/Early Engagement",
      },
    ]);
  });

  it("lists every phase label a work has documents for", () => {
    const options = buildWorkPhaseOptions([
      workPhase(7, "EA Work", "Early"),
      workPhase(7, "EA Work", "Late"),
      workPhase(8, "Other Work", "Early"),
    ]);

    expect(options.map((o) => o.value)).toEqual([
      "work_phase:7:Early",
      "work_phase:7:Late",
      "work_phase:8:Early",
    ]);
    expect(options[1].label).toBe("EA Work - Submitted for - Late");
  });

  it("merges repeated work and phase label pairs into one option", () => {
    const options = buildWorkPhaseOptions([
      workPhase(7, "EA Work", "Early"),
      workPhase(7, "EA Work", "Early"),
    ]);

    expect(options).toHaveLength(1);
  });

  it("keeps work titles containing ' - ' and phases containing colons intact", () => {
    const options = buildWorkPhaseOptions([
      workPhase(9, "Title - with dash", "Part 1: Intro"),
    ]);

    expect(options[0]).toEqual({
      value: "work_phase:9:Part 1: Intro",
      label: "Title - with dash - Submitted for - Part 1: Intro",
    });
  });

  it("skips entries without a work id or phase", () => {
    const options = buildWorkPhaseOptions([
      workPhase(0, "No Id", "Early"),
      workPhase(7, "No Phase", ""),
    ]);

    expect(options).toEqual([]);
  });

  it("shows only the phase when the work has no title", () => {
    const options = buildWorkPhaseOptions([workPhase(7, null, "Early")]);

    expect(options[0].label).toBe("Early");
  });

  it("adds one option per eligible non-work item type, after the works, in the same format", () => {
    const options = buildWorkPhaseOptions(
      [workPhase(7, "EA Work", "Early")],
      [managementPlan, report],
    );

    expect(options.map((o) => o.value)).toEqual([
      "work_phase:7:Early",
      "non_work:MANAGEMENT_PLAN",
      "non_work:REPORT",
    ]);
    expect(options[1].label).toBe(
      "Management Plan & Related Documents - Submitted for - Post Decision",
    );
    expect(options[2].label).toBe(
      "Reports & Recurring Submissions - Submitted for - Post Decision",
    );
  });

  it("handles missing inputs", () => {
    expect(buildWorkPhaseOptions(undefined, undefined)).toEqual([]);
  });
});
