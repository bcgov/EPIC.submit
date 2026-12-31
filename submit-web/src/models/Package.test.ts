import { describe, it, expect } from "vitest";
import {
  PackageStatus,
  SubmissionPackageApprovalType,
  canRequestUpdate,
  locksOnAcknowledgement,
} from "./Package";

const pkg = (status: PackageStatus[], approvalType?: SubmissionPackageApprovalType) =>
  ({ status, type: { approval_type: approvalType } }) as Parameters<typeof canRequestUpdate>[0];

describe("locksOnAcknowledgement", () => {
  it.each([SubmissionPackageApprovalType.A, SubmissionPackageApprovalType.B])(
    "returns true for approval type %s",
    (approvalType) => {
      expect(locksOnAcknowledgement({ approval_type: approvalType })).toBe(true);
    },
  );

  it("returns false for approval type C, which keeps its requests until approval", () => {
    expect(
      locksOnAcknowledgement({ approval_type: SubmissionPackageApprovalType.C }),
    ).toBe(false);
  });

  it("returns false when the type is unknown", () => {
    expect(locksOnAcknowledgement(undefined)).toBe(false);
    expect(locksOnAcknowledgement({})).toBe(false);
  });
});

describe("canRequestUpdate", () => {
  it.each([SubmissionPackageApprovalType.A, SubmissionPackageApprovalType.B])(
    "is false once a type %s package is acknowledged",
    (approvalType) => {
      expect(canRequestUpdate(pkg(["ACKNOWLEDGED"], approvalType))).toBe(false);
    },
  );

  it.each([SubmissionPackageApprovalType.A, SubmissionPackageApprovalType.B])(
    "is true for a type %s package that is not acknowledged yet",
    (approvalType) => {
      expect(canRequestUpdate(pkg(["READY_FOR_ACKNOWLEDGEMENT"], approvalType))).toBe(true);
      expect(canRequestUpdate(pkg(["INTERNAL_VERIFICATION"], approvalType))).toBe(true);
    },
  );

  it("stays true for an acknowledged type C package, which awaits approval", () => {
    expect(
      canRequestUpdate(
        pkg(["ACKNOWLEDGED", "READY_FOR_APPROVAL"], SubmissionPackageApprovalType.C),
      ),
    ).toBe(true);
  });

  it("stays true when the package or its type is missing", () => {
    expect(canRequestUpdate(undefined)).toBe(true);
    expect(canRequestUpdate(pkg(["ACKNOWLEDGED"], undefined))).toBe(true);
  });
});
