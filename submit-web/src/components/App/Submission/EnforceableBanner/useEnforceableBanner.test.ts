import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useStaffEnforceableBanner } from "./useEnforceableBanner";
import { PackageVersion, SubmissionPackage } from "@/models/Package";

const version = (overrides: Partial<PackageVersion>): PackageVersion => ({
  id: 1,
  package_id: 1,
  version: 1,
  original_package_id: 1,
  is_approved: false,
  is_enforceable: false,
  is_latest: false,
  ...overrides,
});

const pkg = (status: string[], typeName = "Revised Application"): SubmissionPackage =>
  ({ status, type: { name: typeName } }) as unknown as SubmissionPackage;

// Package 1 was withdrawn, which created the newer draft Package 2.
const withdrawnVersion = version({ id: 1, package_id: 1, version: 1, is_latest: false });
const draftVersion = version({ id: 2, package_id: 2, version: 2, is_latest: true });
const packageVersions = [draftVersion, withdrawnVersion];

const staffBanner = (currentPackageVersion: PackageVersion, submissionPackage: SubmissionPackage) =>
  renderHook(() =>
    useStaffEnforceableBanner({ packageVersions, currentPackageVersion, submissionPackage }),
  ).result.current;

describe("useStaffEnforceableBanner", () => {
  it("shows no banner on a withdrawn package, even though a newer version replaced it", () => {
    expect(staffBanner(withdrawnVersion, pkg(["WITHDRAWN"]))).toEqual({
      bannerType: "none",
      hasBanner: false,
    });
  });

  it("still shows the not-enforceable banner on an older version that is not withdrawn", () => {
    expect(staffBanner(withdrawnVersion, pkg(["NOT_ACCEPTED"]))).toEqual({
      bannerType: "not-enforceable",
      hasBanner: true,
    });
  });

  it("shows no banner on the latest version awaiting review", () => {
    expect(staffBanner(draftVersion, pkg(["SUBMITTED"])).bannerType).toBe("none");
  });

  it("shows no banner on a withdrawn IPD", () => {
    expect(staffBanner(withdrawnVersion, pkg(["WITHDRAWN"], "IPD")).bannerType).toBe("none");
  });
});
