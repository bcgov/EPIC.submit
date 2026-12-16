import { expect, it } from "vitest";
import { SubmissionPackageType } from "@/models/Package";
import { isProvidedPlan } from "./managementPlan";

it.each([
  [SubmissionPackageType.MANAGEMENT_PLAN, "Provide", true],
  [SubmissionPackageType.IEM, "Provide", true],
  [SubmissionPackageType.IEM, "Review", false],
] as const)("checks %s with purpose %s", (name, purpose, expected) => {
  const condition_attributes = { submitted_to_eao_for: purpose };
  expect(isProvidedPlan({
    type: { id: 1, name, versioning_enabled: true, mandatory: true },
    meta: { main_condition: { condition_attributes } },
  })).toBe(expected);
});
