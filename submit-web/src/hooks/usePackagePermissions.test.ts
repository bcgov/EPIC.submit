import { beforeEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useAccount } from "@/store/accountStore";
import { PackageType, SubmissionPackage } from "@/models/Package";
import { S3_FOLDER } from "@/models/documentUploadConfig";
import { usePackagePermissions } from "./usePackagePermissions";

interface PackageOptions {
  typeName?: string;
  isWorkPackage?: boolean;
  hasAssignment?: boolean;
  workRole?: "TEAM_LEAD" | "TEAM_MEMBER" | null;
}

const pkg = ({
  typeName = "Work Package",
  isWorkPackage = true,
  hasAssignment = true,
  workRole = null,
}: PackageOptions = {}) =>
  ({
    type: { name: typeName } as PackageType,
    account_project_work: isWorkPackage ? { id: 1 } : undefined,
    has_work_assignment: hasAssignment,
    staff_work_role: workRole,
  }) as unknown as SubmissionPackage;

const render = (roles: string[], submissionPackage?: SubmissionPackage, folder?: string) => {
  useAccount.setState({ roles });
  return renderHook(() => usePackagePermissions(submissionPackage, undefined, folder)).result.current;
};

describe("usePackagePermissions", () => {
  beforeEach(() => {
    useAccount.setState({ roles: [] });
  });

  describe("work packages", () => {
    it("honours w_* roles with an active assignment", () => {
      const result = render(["w_view", "w_edit", "w_create"], pkg());
      expect(result).toMatchObject({ canView: true, canEdit: true, canCreate: true, canApprove: false });
    });

    it("refuses every w_* role without an active assignment", () => {
      const result = render(["w_view", "w_edit", "w_create", "w_extended_edit"], pkg({
        hasAssignment: false,
        workRole: "TEAM_LEAD",
      }));
      expect(result).toMatchObject({ canView: false, canEdit: false, canCreate: false, canApprove: false });
    });

    it("lets an assigned Team Lead approve", () => {
      expect(render(["w_extended_edit"], pkg({ workRole: "TEAM_LEAD" })).canApprove).toBe(true);
    });

    it.each([["TEAM_MEMBER"], [null]])("does not let a %s approve", (workRole) => {
      expect(
        render(["w_extended_edit"], pkg({ workRole: workRole as "TEAM_MEMBER" | null })).canApprove,
      ).toBe(false);
    });

    it("lets full_access do everything without an assignment", () => {
      const result = render(["full_access"], pkg({ hasAssignment: false }));
      expect(result).toEqual({ canView: true, canEdit: true, canCreate: true, canApprove: true, canGis: true });
    });
  });

  describe("GIS", () => {
    it("lets gis_default act on GIS documents of an assigned work", () => {
      const result = render(["gis_default"], pkg(), S3_FOLDER.GEOSPATIAL.value);
      expect(result).toMatchObject({ canEdit: true, canGis: true });
    });

    it("refuses gis_default on a work the user is not assigned to", () => {
      const result = render(["gis_default"], pkg({ hasAssignment: false }), S3_FOLDER.GEOSPATIAL.value);
      expect(result).toMatchObject({ canEdit: false, canGis: false });
    });

    it("refuses gis_default outside a work", () => {
      const result = render(["gis_default"], pkg({ typeName: "IEM", isWorkPackage: false }));
      expect(result.canGis).toBe(false);
    });

    it("does not let gis_default edit non-GIS documents", () => {
      expect(render(["gis_default"], pkg()).canEdit).toBe(false);
    });

    it("lets gis_extended_edit act on GIS documents of any package", () => {
      const result = render(["gis_extended_edit"], pkg({ hasAssignment: false }), S3_FOLDER.GEOSPATIAL.value);
      expect(result).toMatchObject({ canEdit: true, canGis: true });
    });
  });

  describe("packages outside a work", () => {
    it("uses the Keycloak MP roles", () => {
      const result = render(["mp_view", "mp_edit"], pkg({ typeName: "Management Plan", isWorkPackage: false }));
      expect(result).toMatchObject({ canView: true, canEdit: true, canCreate: false });
    });

    it("uses the EAO roles for other package types", () => {
      const result = render(["eao_edit"], pkg({ typeName: "Report", isWorkPackage: false, hasAssignment: false }));
      expect(result.canEdit).toBe(true);
    });

    it("handles a missing package and missing roles", () => {
      useAccount.setState({ roles: undefined });
      const result = renderHook(() => usePackagePermissions()).result.current;
      expect(result).toEqual({ canView: false, canEdit: false, canCreate: false, canApprove: false, canGis: false });
    });
  });
});
