import { describe, it, expect } from "vitest";
import { canAddEaoReportDocument, hasWorkPermission, workRoleAllows } from "./utils";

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
  it.each([["TEAM_LEAD"], [null], [undefined]])(
    "allows w_extended_edit when the work role is %s",
    (workRole) => {
      expect(workRoleAllows("w_extended_edit", workRole as never)).toBe(true);
    },
  );

  it("refuses w_extended_edit for a Team Member", () => {
    expect(workRoleAllows("w_extended_edit", "TEAM_MEMBER")).toBe(false);
  });

  it.each(["w_view", "w_edit", "w_create"])(
    "does not narrow %s for a Team Member",
    (role) => {
      expect(workRoleAllows(role, "TEAM_MEMBER")).toBe(true);
    },
  );
});

describe("hasWorkPermission", () => {
  const scopes = ["w_extended_edit"];

  it("allows a Team Lead on the work with w_extended_edit", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_view", "w_edit", "w_extended_edit"],
        scopes,
        workRole: "TEAM_LEAD",
      }),
    ).toBe(true);
  });

  it("refuses a Team Member on the work who holds w_extended_edit from another work", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_view", "w_edit", "w_extended_edit"],
        scopes,
        workRole: "TEAM_MEMBER",
      }),
    ).toBe(false);
  });

  it("falls back to the Keycloak roles when the work role is not synced", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_extended_edit"],
        scopes,
        workRole: null,
      }),
    ).toBe(true);
  });

  it("refuses a Team Lead on the work without the Keycloak role", () => {
    expect(
      hasWorkPermission({
        permissions: ["w_view", "w_edit"],
        scopes,
        workRole: "TEAM_LEAD",
      }),
    ).toBe(false);
  });

  it("never narrows full_access", () => {
    expect(
      hasWorkPermission({
        permissions: ["full_access"],
        scopes,
        workRole: "TEAM_MEMBER",
      }),
    ).toBe(true);
  });
});
