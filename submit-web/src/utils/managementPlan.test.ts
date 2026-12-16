import { describe, expect, it } from "vitest";
import { SubmissionPackageType } from "@/models/Package";
import { isProvidedPlan } from "./managementPlan";

describe("isProvidedPlan", () => {
  it.each([
    SubmissionPackageType.MANAGEMENT_PLAN,
    SubmissionPackageType.IEM,
    SubmissionPackageType.ADDITIONAL_INFORMATION,
  ])("checks the purpose and package type for %s", (name) => {
    for (const purpose of ["Provide", "Approval", "Acceptance", "Satisfaction", "Review"]) {
      const pkg = {
        type: { id: 1, name, versioning_enabled: true, mandatory: true },
        meta: { main_condition: { condition_attributes: { submitted_to_eao_for: purpose } } },
      };
      expect(isProvidedPlan(pkg)).toBe(
        purpose === "Provide" && name !== SubmissionPackageType.ADDITIONAL_INFORMATION,
      );
    }
  });
});
