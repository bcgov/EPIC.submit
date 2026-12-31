import { describe, expect, it } from "vitest";
import { PackageTypePhase, SubmissionPackageType } from "@/models/Package";
import { getPackageTypeKey } from "./packageTypeKey";

const phases = (...ids: number[]): PackageTypePhase[] =>
  ids.map((id, index) => ({
    id,
    name: `Phase ${id}`,
    enable_submit: true,
    is_start: index === 0,
    is_end: index === ids.length - 1,
  }));

describe("getPackageTypeKey", () => {
  it("combines the name with every mapped phase", () => {
    expect(
      getPackageTypeKey({
        name: SubmissionPackageType.IEM,
        phases: phases(1, 2, 3),
      }),
    ).toBe("IEM|1,2,3");
  });

  it("does not depend on the order the phases arrive in", () => {
    expect(
      getPackageTypeKey({
        name: SubmissionPackageType.IEM,
        phases: phases(3, 1, 2),
      }),
    ).toBe("IEM|1,2,3");
  });

  it("tells same-name package types on different phases apart", () => {
    const first = getPackageTypeKey({
      name: SubmissionPackageType.ADDITIONAL_INFORMATION,
      phases: phases(1, 2),
    });
    const second = getPackageTypeKey({
      name: SubmissionPackageType.ADDITIONAL_INFORMATION,
      phases: phases(3, 4),
    });

    expect(first).not.toBe(second);
  });

  it("leaves the phases empty for a phase-less package type", () => {
    expect(
      getPackageTypeKey({
        name: SubmissionPackageType.MANAGEMENT_PLAN,
        phases: [],
      }),
    ).toBe("Management Plan|");
    expect(
      getPackageTypeKey({ name: SubmissionPackageType.MANAGEMENT_PLAN }),
    ).toBe("Management Plan|");
  });
});
