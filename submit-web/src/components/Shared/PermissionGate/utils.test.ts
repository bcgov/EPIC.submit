import { describe, it, expect } from "vitest";
import {
  canAddEaoReportDocument,
  hasGisPermission,
  hasWorkPermission,
  workRoleAllows,
} from "./utils";

describe("canAddEaoReportDocument", () => {
  it.each([
    ["MPT Staff", ["eao_view", "mp_edit"]],
    ["MPT Manager", ["eao_view", "mp_extended_edit"]],
    ["full access", ["full_access"]],
  ])("allows %s", (_label, roles) => {
    expect(canAddEaoReportDocument(roles)).toBe(true);
  });

  it.each([
    ["view-only EAO staff", ["eao_view"]],
    ["EAO editors without an MPT role", ["eao_view", "eao_edit", "eao_create"]],
    ["MPT viewers and creators", ["mp_view", "mp_create"]],
    ["no roles", []],
  ])("denies %s", (_label, roles) => {
    expect(canAddEaoReportDocument(roles)).toBe(false);
  });

  it("denies when roles are not loaded", () => {
    expect(canAddEaoReportDocument(undefined)).toBe(false);
  });
});

describe("workRoleAllows", () => {
  it("allows w_extended_edit for a Team Lead", () => {
    expect(workRoleAllows("w_extended_edit", "TEAM_LEAD")).toBe(true);
  });

  it.each([["TEAM_MEMBER"], [null], [undefined]])(
    "refuses w_extended_edit when the work role is %s",
    (workRole) => {
      expect(workRoleAllows("w_extended_edit", workRole as never)).toBe(false);
    },
  );

  it.each(["w_view", "w_edit", "w_create", "gis_default"])(
    "does not narrow %s for a Team Member",
    (role) => {
      expect(workRoleAllows(role, "TEAM_MEMBER")).toBe(true);
    },
  );
});

describe("hasWorkPermission", () => {
  const scopes = ["w_extended_edit"];

  it("allows a Team Lead assigned to the work with w_extended_edit", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_view", "w_edit", "w_extended_edit"],
        scopes,
        workRole: "TEAM_LEAD",
        hasAssignment: true,
      }),
    ).toBe(true);
  });

  it("refuses a Team Member on the work who holds w_extended_edit from another work", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_view", "w_edit", "w_extended_edit"],
        scopes,
        workRole: "TEAM_MEMBER",
        hasAssignment: true,
      }),
    ).toBe(false);
  });

  it("refuses w_extended_edit when the work role is not synced", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_extended_edit"],
        scopes,
        workRole: null,
        hasAssignment: true,
      }),
    ).toBe(false);
  });

  it("refuses every work role without an active assignment", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_view", "w_edit", "w_extended_edit"],
        scopes: ["w_edit"],
        workRole: "TEAM_LEAD",
        hasAssignment: false,
      }),
    ).toBe(false);
  });

  it("allows w_edit with an active assignment and any work role", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_edit"],
        scopes: ["w_edit"],
        workRole: null,
        hasAssignment: true,
      }),
    ).toBe(true);
  });

  it("refuses a Team Lead on the work without the Keycloak role", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_view", "w_edit"],
        scopes,
        workRole: "TEAM_LEAD",
        hasAssignment: true,
      }),
    ).toBe(false);
  });

  it("uses the Keycloak roles only outside a work", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_extended_edit"],
        scopes,
        isWorkPackage: false,
      }),
    ).toBe(true);
  });

  it("never narrows full_access", () => {
    expect(
      hasWorkPermission({
        permissions: ["full_access"],
        scopes,
        workRole: "TEAM_MEMBER",
        hasAssignment: false,
      }),
    ).toBe(true);
  });
});

describe("hasGisPermission", () => {
  it.each([["gis_extended_edit"], ["full_access"]])(
    "allows %s on any package",
    (role) => {
      expect(
        hasGisPermission({ permissions: [role], isWorkPackage: false, hasAssignment: false }),
      ).toBe(true);
    },
  );

  it("allows gis_default on an assigned work package", () => {
    expect(
      hasGisPermission({ permissions: ["gis_default"], isWorkPackage: true, hasAssignment: true }),
    ).toBe(true);
  });

  it("refuses gis_default without an assignment", () => {
    expect(
      hasGisPermission({ permissions: ["gis_default"], isWorkPackage: true, hasAssignment: false }),
    ).toBe(false);
  });

  it("refuses gis_default outside a work", () => {
    expect(
      hasGisPermission({ permissions: ["gis_default"], isWorkPackage: false, hasAssignment: true }),
    ).toBe(false);
  });

  it("refuses assigned users without a GIS role", () => {
    expect(
      hasGisPermission({ permissions: ["w_edit"], isWorkPackage: true, hasAssignment: true }),
    ).toBe(false);
  });
});
