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
    condition_number: 30,
    plan_name: "IEM Terms",
    main_condition: { condition_attributes: {} },
  },
] as unknown as PlanRequirement[];

// themeBlue90 is #1E5189, i.e. rgb(30, 81, 137), the colour specified by UX.
const LINK_BLUE = BCDesignTokens.themeBlue90;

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

  it("renders a non-startable plan name bold in link blue", () => {
    renderTable(false);
    const name = screen.getByText("IEM Terms");
    expect(resolvedColor(name)).toBe(LINK_BLUE);
    expect(getComputedStyle(name).fontWeight).toBe("700");
  });
});
