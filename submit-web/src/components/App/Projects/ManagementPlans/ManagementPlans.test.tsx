import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { BCDesignTokens } from "epic.theme";
import { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewManagementPlan } from "@/components/App/NewSubmission/NewManagementPlan";
import { QUERY_KEY } from "@/hooks/api/constants";
import { SubmissionPackageType } from "@/models/Package";
import { createDefaultAccountProject } from "@/models/Project";
import { ACCOUNT_USER_PERMISSIONS, USER_MANAGEMENT_ROLE } from "@/models/Role";
import { USER_TYPE } from "@/models/User";
import { useAccount } from "@/store/accountStore";
import { conditionLibraryRequest, submitRequest } from "@/utils/axiosUtils";
import { ManagementPlansCard } from "./ManagementPlansCard";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => navigate,
  Link: ({ children, search }: { children: ReactNode; search: unknown }) => (
    <a href={JSON.stringify(search)}>{children}</a>
  ),
}));
vi.mock("@/utils/config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/config")>();
  return {
    ...actual,
    AppConfig: {
      ...actual.AppConfig,
      supportMpEmail: "EAO.ManagementPlanSupport@gov.bc.ca",
    },
  };
});
vi.mock("@/utils/axiosUtils", () => ({
  submitRequest: vi.fn(),
  conditionLibraryRequest: vi.fn(),
}));

const selection = {
  type: SubmissionPackageType.IEM,
  condition_number: "30",
  plan_name: "IEM Terms",
} as const;
const requirement = {
  ...selection,
  main_condition: {
    condition_name: "Independent monitoring",
    condition_attributes: {
      requires_consultation: "true",
      parties_required_to_be_consulted: ["ENV"],
      submitted_to_eao_for: "Approval",
    },
  },
};
const pending = { group: "not_started", count: 1, rows: [requirement] };
const active = { group: "active", count: 0, rows: [] };
const completed = { group: "review_completed", count: 0, rows: [] };
const project = createDefaultAccountProject();
project.id = 12;
project.project.epic_guid = "guid";
const card = <ManagementPlansCard accountProjectId={project.id} />;

function mount(component: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    ...render(
      <QueryClientProvider client={client}>{component}</QueryClientProvider>,
    ),
    client,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  useAccount.setState({
    userType: USER_TYPE.PROPONENT,
    userId: 1,
    userManagementRoles: [
      {
        account_project_id: project.id,
        account_user_id: 1,
        role_id: 1,
        package_ids: [],
        original_package_ids: [],
        package_names: [],
        role_name: USER_MANAGEMENT_ROLE.PROJECT_ADMIN,
        permissions: [ACCOUNT_USER_PERMISSIONS.CREATE_PACKAGE],
      },
    ],
  });
  vi.mocked(submitRequest).mockResolvedValue({
    groups: [active, pending, completed],
  });
});
afterEach(cleanup);

describe("Management plan project cards", () => {
  it("uses the search result count without fetching the unfiltered card", () => {
    mount(
      <ManagementPlansCard
        accountProjectId={project.id}
        searchGroups={[{ group: "not_started", rows: [], count: 0 }]}
      />,
    );
    expect(screen.getByRole("button", { name: "Not Started, 0 plans" })).toBeVisible();
    expect(submitRequest).not.toHaveBeenCalled();
  });

  it("links the selected requirement and remembers the proponent's collapsed group", async () => {
    const { unmount } = mount(card);
    const toggle = await screen.findByRole("button", {
      name: "Not Started, 1 plan",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "IEM Terms" })).toHaveAttribute(
      "href",
      JSON.stringify({ plan: selection }),
    );
    expect(
      screen.getByRole("button", {
        name: "Review Completed by the EAO, 0 plans",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New Submission" })).toBeNull();
    fireEvent.click(toggle);
    unmount();
    mount(card);
    expect(
      await screen.findByRole("button", { name: "Not Started, 1 plan" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it.each([
    [USER_TYPE.PROPONENT, "NEW", "New"],
    [USER_TYPE.STAFF, "CREATED", "Created"],
  ] as const)(
    "shows the first active package badge for %s",
    async (userType, status, label) => {
      useAccount.setState({ userType });
      const pkg = {
        id: 42,
        name: "Water Plan",
        account_project_id: project.id,
        type: { name: SubmissionPackageType.MANAGEMENT_PLAN },
        meta: { main_condition: { condition_number: 30 } },
        status: [status],
      };
      vi.mocked(submitRequest).mockResolvedValue({
        groups: [
          { ...active, count: 1, rows: [pkg] },
          { ...pending, count: 0, rows: [] },
          completed,
        ],
      });
      mount(card);
      const row = await screen.findByRole("row", { name: /Water Plan/ });
      expect(within(row).getByText(label, { exact: true })).toBeVisible();
      expect(
        screen.getByRole("button", { name: "Not Started, 0 plans" }),
      ).toBeInTheDocument();
    },
  );

  it("opens a read-only staff table with empty dates and an accessible status", async () => {
    useAccount.setState({ userType: USER_TYPE.STAFF });
    mount(card);
    const toggle = await screen.findByRole("button", {
      name: "Not Started, 1 plan",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    const cells = within(
      screen.getByText("IEM Terms").closest("tr")!,
    ).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual([
      "30",
      "IEM Terms",
      "Approval",
      "",
      "",
      "",
      "",
      "-Not started",
    ]);
    expect(screen.queryByRole("link", { name: "IEM Terms" })).toBeNull();
  });

  it("sorts submissions by Submitted On and hides the toggle without rows", async () => {
    useAccount.setState({ userType: USER_TYPE.STAFF });
    const plan = (id: number, condition: number, submitted_on?: string) => ({
      id,
      name: `Plan ${id}`,
      account_project_id: project.id,
      type: { name: SubmissionPackageType.MANAGEMENT_PLAN },
      meta: { main_condition: { condition_number: condition } },
      status: ["SUBMITTED"],
      submitted_on,
    });
    vi.mocked(submitRequest).mockResolvedValue({
      groups: [
        {
          ...active,
          count: 3,
          rows: [plan(1, 9, "2026-02-01T10:00:00"), plan(2, 3), plan(3, 5, "2026-04-01T10:00:00")],
        },
        pending,
        completed,
      ],
    });
    mount(card);
    const names = async () =>
      (await screen.findAllByText(/^Plan \d$/)).map((el) => el.textContent);
    expect(await names()).toEqual(["Plan 2", "Plan 3", "Plan 1"]);
    fireEvent.click(screen.getByRole("button", { name: "Submitted On" }));
    expect(await names()).toEqual(["Plan 3", "Plan 1", "Plan 2"]);
    expect(
      screen.getByRole("group", { name: "Sort management plans by" }),
    ).toBeVisible();

    cleanup();
    vi.mocked(submitRequest).mockResolvedValue({ groups: [active, pending, completed] });
    mount(card);
    await screen.findByText("IEM Terms");
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("displays a plan as text for a proponent without create permission", async () => {
    useAccount.setState({ userManagementRoles: [] });
    mount(card);
    expect(await screen.findByText("IEM Terms")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "IEM Terms" })).toBeNull();
  });

  it("styles the Active Submissions count badge like the other group badges", async () => {
    mount(card);
    const activeHeader = (await screen.findByText("Active Submissions"))
      .parentElement!;
    const notStartedHeader = screen.getByRole("button", {
      name: "Not Started, 1 plan",
    });
    const badgeStyle = (header: HTMLElement) => {
      const style = getComputedStyle(
        header.querySelector(".MuiChip-root")!,
      );
      return {
        backgroundColor: style.backgroundColor,
        border: style.border,
        borderRadius: style.borderRadius,
        fontWeight: style.fontWeight,
        height: style.height,
      };
    };
    expect(badgeStyle(activeHeader)).toEqual(badgeStyle(notStartedHeader));
    expect(badgeStyle(activeHeader).backgroundColor).toBe(
      BCDesignTokens.themeBlue20,
    );
  });

  it("omits the group when the API restricts the user to assigned packages", async () => {
    vi.mocked(submitRequest).mockResolvedValue({ groups: [active, completed] });
    mount(card);
    await screen.findByText("Active Submissions");
    expect(screen.queryByRole("button", { name: /Not Started/ })).toBeNull();
  });

  it("distinguishes an unavailable list from zero plans and supports retry", async () => {
    vi.mocked(submitRequest).mockResolvedValueOnce({
      groups: [
        active,
        {
          ...pending,
          count: null,
          rows: null,
          error: "Conditions unavailable",
        },
        completed,
      ],
    });
    mount(card);
    await screen.findByRole("button", {
      name: "Not Started, count unavailable",
    });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("link", { name: "IEM Terms" }),
    ).toBeInTheDocument();
  });
});

describe("responsibility statement", () => {
  const statement =
    /every management plan your certificate requires is listed here/;

  it("shows the statement to a proponent below the hint", () => {
    mount(<ManagementPlansCard accountProjectId={project.id} searchGroups={[]} />);
    const hint = screen.getByText(/Select a submission name below/);
    const line = screen.getByText(statement);
    expect(
      hint.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the statement to staff, who have no hint", () => {
    useAccount.setState({ userType: USER_TYPE.STAFF });
    mount(<ManagementPlansCard accountProjectId={project.id} searchGroups={[]} />);
    expect(screen.queryByText(/Select a submission name below/)).toBeNull();
    expect(screen.getByText(statement)).toBeInTheDocument();
  });

  it("still shows the statement when the plans fail to load", async () => {
    vi.mocked(submitRequest).mockRejectedValue(new Error("boom"));
    mount(card);
    expect(
      await screen.findByText("Could not load management plans."),
    ).toBeInTheDocument();
    expect(screen.getByText(statement)).toBeInTheDocument();
  });
});

describe("Creating a selected requirement", () => {
  const form = (
    <NewManagementPlan accountProject={project} selection={selection} />
  );
  it("goes straight to the existing package when the selected plan has already started", async () => {
    vi.mocked(submitRequest).mockResolvedValue({
      groups: [
        active,
        {
          ...pending,
          rows: [],
          count: 0,
          started_plans: [
            { ...selection, condition_number: "2", package_id: 21 },
            { ...selection, package_id: 42 },
          ],
        },
        completed,
      ],
    });
    mount(form);
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/proponent/projects/12/submission-packages/42",
        replace: true,
      }),
    );
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Loading selected plan")).toBeVisible();
    expect(screen.queryByText(/no longer available/)).toBeNull();
    expect(screen.queryByRole("button", { name: "View Submission" })).toBeNull();
    expect(screen.queryByText(/already been created/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Create Submission" }),
    ).toBeNull();
    expect(submitRequest).toHaveBeenCalledTimes(1);
  });

  it("tells the user who to contact when the information is incorrect", async () => {
    mount(form);
    expect(screen.queryByText(/If the information displayed is incorrect/))
      .toBeNull();
    fireEvent.click(
      await screen.findByRole("radio", {
        name: "No, this information is incorrect",
      }),
    );
    expect(
      screen.getByText(
        (_, node) =>
          node?.getAttribute("role") === "alert" &&
          node.textContent ===
            "If the information displayed is incorrect, please contact the EAO at EAO.ManagementPlanSupport@gov.bc.ca",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "EAO.ManagementPlanSupport@gov.bc.ca" }),
    ).toHaveAttribute("href", "mailto:EAO.ManagementPlanSupport@gov.bc.ca");
  });

  it("offers a way back when the selected requirement was removed", async () => {
    vi.mocked(submitRequest).mockResolvedValue({
      groups: [
        active,
        {
          ...pending,
          rows: [],
          count: 0,
          started_plans: [
            { ...selection, condition_number: "2", package_id: 21 },
          ],
        },
        completed,
      ],
    });
    mount(form);
    expect(
      await screen.findByRole("button", { name: "Back to project" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "View Submission" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Create Submission" }),
    ).toBeNull();
  });

  it("shows every consultation party from a legacy string on the creation screen", async () => {
    const legacyCondition = {
      ...requirement.main_condition,
      condition_attributes: {
        ...requirement.main_condition.condition_attributes,
        parties_required_to_be_consulted: " Nation A, Nation B ",
      },
    };
    vi.mocked(submitRequest).mockResolvedValue({
      groups: [
        active,
        {
          ...pending,
          rows: [{ ...requirement, main_condition: legacyCondition }],
        },
        completed,
      ],
    });
    mount(form);
    const parties = within(await screen.findByRole("list")).getAllByRole(
      "listitem",
    );
    expect(parties.map((party) => party.textContent)).toEqual([
      "Nation A",
      "Nation B",
    ]);
  });

  it("cancels without creating a package", async () => {
    mount(form);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(navigate).toHaveBeenCalled();
    expect(submitRequest).toHaveBeenCalledTimes(1);
    expect(submitRequest).toHaveBeenCalledWith({
      url: "/projects/12/management-plans",
    });
  });
  it("sends the selected requirement and supporting numbers only on confirmation and opens the returned package", async () => {
    vi.mocked(conditionLibraryRequest).mockResolvedValue({
      conditions: ["30", "A35", "A35"].map((condition_number) => ({
        condition_number,
        condition_name: "Monitoring",
        condition_attributes: { requires_management_plan: "true" },
      })),
    });
    const { client } = mount(form);
    await screen.findByText("ENV");
    fireEvent.click(
      screen.getByRole("button", { name: /Add another condition/ }),
    );
    fireEvent.mouseDown(await screen.findByRole("combobox"));
    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(1);
    fireEvent.click(options[0]);
    expect(screen.getByText("Condition A35")).toBeInTheDocument();
    expect(submitRequest).toHaveBeenCalledTimes(1);
    vi.mocked(submitRequest).mockResolvedValueOnce({ id: 42 });
    fireEvent.click(screen.getByRole("button", { name: "Create Submission" }));
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/proponent/projects/12/submission-packages/42",
        replace: true,
      }),
    );
    expect(submitRequest).toHaveBeenCalledWith({
      url: "/projects/12/management-plans",
      method: "post",
      data: { ...selection, supporting_condition_numbers: ["A35"] },
    });
    expect(client.getQueryData([QUERY_KEY.SUBMISSION_PACKAGE, 42])).toEqual({
      id: 42,
    });
    expect(submitRequest).toHaveBeenCalledTimes(3);
  });
});
