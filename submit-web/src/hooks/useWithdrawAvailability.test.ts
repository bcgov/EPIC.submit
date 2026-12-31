import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { SubmissionPackage } from "@/models/Package";
import { useWithdrawAvailability } from "./useWithdrawAvailability";

const buildPackage = (overrides: Record<string, unknown>) =>
  ({ status: ["ACKNOWLEDGED", "UPDATED"], ...overrides }) as unknown as SubmissionPackage;

const isDisabled = (submissionPackage?: SubmissionPackage) =>
  renderHook(() => useWithdrawAvailability(submissionPackage)).result.current
    .isWithdrawDisabled;

describe("useWithdrawAvailability", () => {
  it("enables the button when the backend allows withdrawal", () => {
    expect(isDisabled(buildPackage({ can_withdraw: true }))).toBe(false);
  });

  it("keeps the button enabled for an acknowledged package that shows Updated", () => {
    expect(
      isDisabled(
        buildPackage({ status: ["ACKNOWLEDGED", "UPDATED"], can_withdraw: true }),
      ),
    ).toBe(false);
  });

  it("disables the button when the backend does not allow withdrawal", () => {
    expect(isDisabled(buildPackage({ can_withdraw: false }))).toBe(true);
  });

  it("disables the button when the flag is missing", () => {
    expect(isDisabled(buildPackage({}))).toBe(true);
  });

  it("disables the button when there is no package yet", () => {
    expect(isDisabled(undefined)).toBe(true);
  });

  it("disables the button once the package is withdrawn", () => {
    expect(
      isDisabled(buildPackage({ status: ["WITHDRAWN"], can_withdraw: true })),
    ).toBe(true);
  });
});
