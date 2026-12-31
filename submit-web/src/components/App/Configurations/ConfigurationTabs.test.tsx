import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ConfigurationTabs } from "./ConfigurationTabs";
import { getActiveTab } from "./configurationTabsUtils";

const navigate = vi.fn();
const routerState = vi.hoisted(() => ({ pathname: "/staff/configurations" }));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { pathname: routerState.pathname } }),
}));

describe("getActiveTab", () => {
  it("selects the banner tab outside the package type pages", () => {
    expect(getActiveTab("/staff/configurations")).toBe("banner");
    expect(getActiveTab("/staff/configurations/")).toBe("banner");
  });

  it("selects the phases tab on the phases page", () => {
    expect(getActiveTab("/staff/configurations/phases")).toBe("phases");
  });

  it("selects the item types tab on the item types page", () => {
    expect(getActiveTab("/staff/configurations/item-types")).toBe("item-types");
    expect(getActiveTab("/staff/configurations/item-types/new")).toBe("item-types");
    expect(getActiveTab("/staff/configurations/item-types/12")).toBe("item-types");
  });

  it("selects the package types tab for every package type page", () => {
    expect(getActiveTab("/staff/configurations/package-types")).toBe("package-types");
    expect(getActiveTab("/staff/configurations/package-types/new")).toBe("package-types");
    expect(getActiveTab("/staff/configurations/package-types/12")).toBe("package-types");
  });
});

describe("ConfigurationTabs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routerState.pathname = "/staff/configurations";
  });

  it("shows both tabs with the banner tab selected on the banner page", () => {
    render(<ConfigurationTabs />);

    expect(screen.getByRole("tab", { name: "Banner" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Package Types" })).toHaveAttribute("aria-selected", "false");
  });

  it("selects the package types tab on a package type page", () => {
    routerState.pathname = "/staff/configurations/package-types/7";
    render(<ConfigurationTabs />);

    expect(screen.getByRole("tab", { name: "Package Types" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows a phases tab and selects it on the phases page", () => {
    routerState.pathname = "/staff/configurations/phases";
    render(<ConfigurationTabs />);

    expect(screen.getByRole("tab", { name: "Phases" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Banner" })).toHaveAttribute("aria-selected", "false");
  });

  it("navigates when another tab is chosen", () => {
    render(<ConfigurationTabs />);

    fireEvent.click(screen.getByRole("tab", { name: "Package Types" }));
    fireEvent.click(screen.getByRole("tab", { name: "Item Types" }));
    fireEvent.click(screen.getByRole("tab", { name: "Phases" }));

    expect(navigate).toHaveBeenNthCalledWith(1, { to: "/staff/configurations/package-types" });
    expect(navigate).toHaveBeenNthCalledWith(2, { to: "/staff/configurations/item-types" });
    expect(navigate).toHaveBeenNthCalledWith(3, { to: "/staff/configurations/phases" });
  });
});
