import { describe, it, expect } from "vitest";
import {
  SubmissionPackageApprovalType,
  closesUpdateRequestsOnAcknowledgement,
} from "./Package";

describe("closesUpdateRequestsOnAcknowledgement", () => {
  it.each([SubmissionPackageApprovalType.A, SubmissionPackageApprovalType.B])(
    "returns true for approval type %s",
    (approvalType) => {
      expect(closesUpdateRequestsOnAcknowledgement({ approval_type: approvalType })).toBe(true);
    },
  );

  it("returns false for approval type C, which keeps its requests until approval", () => {
    expect(
      closesUpdateRequestsOnAcknowledgement({ approval_type: SubmissionPackageApprovalType.C }),
    ).toBe(false);
  });

  it("returns false when the type is unknown", () => {
    expect(closesUpdateRequestsOnAcknowledgement(undefined)).toBe(false);
    expect(closesUpdateRequestsOnAcknowledgement({})).toBe(false);
  });
});
