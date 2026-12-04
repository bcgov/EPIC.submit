import { describe, expect, it } from "vitest";
import { SubmissionPackageType } from "@/models/Package";
import { getPackageTypeKey } from "./packageTypeKey";

describe("getPackageTypeKey", () => {
  it("combines the name with the start and end phase", () => {
    expect(
      getPackageTypeKey({
        name: SubmissionPackageType.IEM,
        start_phase_id: 1,
        end_phase_id: 2,
      }),
    ).toBe("IEM|1|2");
  });

  it("tells same-name package types on different phases apart", () => {
    const first = getPackageTypeKey({
      name: SubmissionPackageType.ADDITIONAL_INFORMATION,
      start_phase_id: 1,
      end_phase_id: 2,
    });
    const second = getPackageTypeKey({
      name: SubmissionPackageType.ADDITIONAL_INFORMATION,
      start_phase_id: 3,
      end_phase_id: 4,
    });
    expect(first).not.toBe(second);
  });

  it("leaves the phases empty for a phase-less package type", () => {
    expect(
      getPackageTypeKey({
        name: SubmissionPackageType.MANAGEMENT_PLAN,
        start_phase_id: null,
        end_phase_id: undefined,
      }),
    ).toBe("Management Plan||");
  });
});
