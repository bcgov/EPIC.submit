import { screen } from "@testing-library/react";
import { BCDesignTokens } from "epic.theme";
import { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SubmissionPackageType } from "@/models/Package";
import { PlanRequirement } from "@/models/ManagementPlan";
import { USER_TYPE } from "@/models/User";
import { useAccount } from "@/store/accountStore";
import { renderWithTheme, resolvedColor } from "@/test/themeUtils";
import { NotStartedTable } from "./NotStartedTable";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}));

const requirements = [
  {
    type: SubmissionPackageType.IEM,
    condition_number: "30",
    plan_name: "IEM Terms",
    main_condition: { condition_attributes: {} },
  },
] as unknown as PlanRequirement[];

// themeBlue90 is #1E5189, the link colour specified by UX.
const LINK_BLUE = BCDesignTokens.themeBlue90;
const TEXT_BLACK = BCDesignTokens.typographyColorPrimary;

const renderTable = (canStart: boolean) =>
  renderWithTheme(
    <NotStartedTable
      requirements={requirements}
      accountProjectId={1}
      isStaff={false}
      canStart={canStart}
    />,
  );

describe("NotStartedTable", () => {
  beforeEach(() => {
    useAccount.setState({ userType: USER_TYPE.PROPONENT });
  });

  it("renders a startable plan name bold in link blue", () => {
    renderTable(true);
    const name = screen.getByRole("link", { name: "IEM Terms" });
    expect(resolvedColor(name.parentElement!)).toBe(LINK_BLUE);
    expect(getComputedStyle(name.parentElement!).fontWeight).toBe("700");
  });

  it("keeps a startable plan name bold despite the app-wide link weight", () => {
    // App.scss sets `a { font-weight: 500 }` globally.
    const global = document.createElement("style");
    global.textContent = "a { font-weight: 500; }";
    document.head.appendChild(global);
    try {
      renderTable(true);
      const link = screen.getByRole("link", { name: "IEM Terms" });
      const weight = getComputedStyle(link).fontWeight;
      expect(
        weight === "inherit"
          ? getComputedStyle(link.parentElement!).fontWeight
          : weight,
      ).toBe("700");
    } finally {
      global.remove();
    }
  });

  it("renders a non-startable plan name bold in black, not as a link", () => {
    renderTable(false);
    const name = screen.getByText("IEM Terms");
    expect(screen.queryByRole("link")).toBeNull();
    expect(resolvedColor(name)).toBe(TEXT_BLACK);
    expect(getComputedStyle(name).fontWeight).toBe("700");
  });

  it("renders a plan name bold in black for EAO staff", () => {
    useAccount.setState({ userType: USER_TYPE.STAFF });
    renderWithTheme(
      <NotStartedTable
        requirements={requirements}
        accountProjectId={1}
        isStaff
        canStart={false}
      />,
    );
    const name = screen.getByText("IEM Terms");
    expect(screen.queryByRole("link")).toBeNull();
    expect(resolvedColor(name)).toBe(TEXT_BLACK);
    expect(getComputedStyle(name).fontWeight).toBe("700");
  });
});
