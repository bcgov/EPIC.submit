import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SubmissionPackage } from "@/models/Package";
import { ReportsRecurringCard } from "./ReportsRecurringCard";
import { ALL_PHASES, REPORTS_EMPTY_STATE_MESSAGE } from "./constants";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children }: { to: string; params: { projectId: string }; children: React.ReactNode }) => (
    <a href={to.replace("$projectId", params.projectId)}>{children}</a>
  ),
  useNavigate: () => vi.fn(),
}));

const makeReportPackage = (
  id: number,
  phase: string,
  conditionNumber: number,
  lastSubmittedOn: string | null = null,
): SubmissionPackage =>
  ({
    id,
    name: `Package ${id}`,
    status: [],
    type_id: 1,
    type: {
      id: 1,
      name: "Report",
      versioning_enabled: false,
      mandatory: false,
    },
    items: [],
    account_project_id: 1,
    last_submitted_on: lastSubmittedOn,
    update_requests: [],
    all_update_requests: [],
    version: {
      id,
      package_id: id,
      version: 1,
      original_package_id: id,
      is_approved: false,
      is_enforceable: false,
      is_latest: true,
    },
    project_report: {
      id,
      project_id: 1,
      report_id: id,
      phase,
      condition_number: conditionNumber,
      frequency: "Annually",
      timing: "Within 30 days",
      display_name: `Report ${id}`,
    },
  }) as unknown as SubmissionPackage;

describe("ReportsRecurringCard", () => {
  it("retains the intro link when search hides the row", () => {
    render(
      <ReportsRecurringCard
        projectId={1}
        otherReportsProjectId={1}
        reportPackages={[]}
        showOtherReportsRow={false}
      />,
    );
    const name = "Other Reports & Recurring Submissions";
    expect(screen.getByRole("link", { name })).toHaveAttribute(
      "href",
      "/proponent/projects/1/other-reports",
    );
    expect(screen.queryByRole("button", { name })).toBeNull();
  });

  it("sorts each phase by Last Submitted and keeps expanded phases open", () => {
    render(
      <ReportsRecurringCard
        projectId={1042}
        reportPackages={[
          makeReportPackage(1, "Construction", 2, "2026-01-01"),
          makeReportPackage(2, "Construction", 9, "2026-06-01"),
          makeReportPackage(3, "Construction", 5),
        ]}
      />,
    );
    const names = () =>
      screen.getAllByText(/^Report \d$/).map((el) => el.textContent);
    fireEvent.click(screen.getByRole("button", { name: /Construction/ }));
    const group = screen.getByRole("group", {
      name: "Sort reports and notifications by",
    });
    const byCondition = screen.getByRole("button", { name: "Condition #" });
    expect(group).toContainElement(byCondition);
    expect(byCondition).toHaveAttribute("aria-pressed", "true");
    expect(names()).toEqual(["Report 1", "Report 3", "Report 2"]);

    fireEvent.click(screen.getByRole("button", { name: "Last Submitted" }));
    expect(names()).toEqual(["Report 2", "Report 1", "Report 3"]);
    expect(
      screen.getByRole("button", { name: /Construction/ }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  it("hides the sort toggle when there are no obligations", () => {
    render(<ReportsRecurringCard projectId={1} reportPackages={[]} />);
    expect(screen.queryByRole("group")).toBeNull();
  });

  const statement =
    /every report and recurring submission your certificate requires is submitted on time/;

  it("shows the responsibility statement above the empty state", () => {
    render(<ReportsRecurringCard projectId={1} reportPackages={[]} />);
    const line = screen.getByText(statement);
    const empty = screen.getByText(REPORTS_EMPTY_STATE_MESSAGE);
    expect(
      line.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it.each(["proponent", "staff"] as const)(
    "shows the audience-specific introduction to %s when obligations are listed",
    (audience) => {
      render(
        <ReportsRecurringCard
          projectId={1}
          audience={audience}
          reportPackages={[makeReportPackage(1, ALL_PHASES, 7)]}
        />,
      );
      expect(
        screen.getByText(
          audience === "staff"
            ? /Reports not listed can be submitted through/
            : statement,
        ),
      ).toBeInTheDocument();
    },
  );

  it.each(["proponent", "staff"] as const)(
    "links the empty Other Reports row for %s",
    (audience) => {
      render(
        <ReportsRecurringCard
          projectId={1}
          otherReportsProjectId={1}
          reportPackages={[]}
          audience={audience}
        />,
      );
      const links = screen.getAllByRole("link", {
        name: "Other Reports & Recurring Submissions",
      });
      expect(links).toHaveLength(1);
      expect(screen.getByRole("button", {name: "Other Reports & Recurring Submissions"})).not.toHaveAttribute("href");
      for (const link of links) {
        expect(link).toHaveAttribute(
          "href",
          `/${audience}/projects/1/other-reports`,
        );
      }
      expect(screen.queryByText("Latest Submission:")).toBeNull();
    },
  );

  it("shows the empty state when there are no obligations", () => {
    render(<ReportsRecurringCard projectId={1} reportPackages={[]} />);
    expect(screen.getByText(REPORTS_EMPTY_STATE_MESSAGE)).toBeInTheDocument();
  });

  it("renders All Phases without a collapse toggle button", () => {
    render(
      <ReportsRecurringCard
        projectId={1}
        reportPackages={[makeReportPackage(1, ALL_PHASES, 7)]}
      />,
    );
    // No phase-group toggle button should exist for an All Phases only list.
    expect(
      screen
        .queryAllByRole("button")
        .filter((button) => button.hasAttribute("aria-expanded")),
    ).toHaveLength(0);
    expect(screen.getByText("Report 1")).toBeInTheDocument();
  });

  it("pins Any Phase as Required and phase-less reports above other phases", () => {
    render(
      <ReportsRecurringCard
        projectId={203}
        reportPackages={[
          makeReportPackage(1, "Construction", 3),
          makeReportPackage(2, "Any Phase as Required", 7),
          makeReportPackage(3, "", 8),
        ]}
      />,
    );

    const pinned = screen.getByLabelText(
      "Any Phase as Required, 2 reports/notifications",
    );
    expect(pinned).toHaveTextContent("Any Phase as Required");
    expect(screen.getByText("Report 2")).toBeInTheDocument();
    expect(screen.getByText("Report 3")).toBeInTheDocument();

    const toggles = screen
      .queryAllByRole("button")
      .filter((button) => button.hasAttribute("aria-expanded"));
    expect(toggles.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Construction, 1 report/notification",
    ]);
    expect(
      pinned.compareDocumentPosition(toggles[0]) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("renders other phase groups as accessible toggle buttons that expand", async () => {
    render(
      <ReportsRecurringCard
        projectId={1}
        reportPackages={[
          makeReportPackage(1, ALL_PHASES, 7),
          makeReportPackage(2, "Construction", 3),
        ]}
      />,
    );

    const toggle = screen.getByRole("button", {
      name: "Construction, 1 report/notification",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Report 2")).toBeInTheDocument();
  });

  it("renders the column headers in every phase group", () => {
    render(
      <ReportsRecurringCard
        projectId={201}
        reportPackages={[
          makeReportPackage(1, ALL_PHASES, 7),
          makeReportPackage(2, "Construction", 3),
        ]}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Construction, 1 report/notification",
      }),
    );

    expect(
      screen.getAllByRole("columnheader", { name: "Cond #" }),
    ).toHaveLength(2);
    expect(
      screen.getAllByRole("columnheader", { name: "Status" }),
    ).toHaveLength(2);
  });

  it("renders the column headers when there is no All Phases group", () => {
    render(
      <ReportsRecurringCard
        projectId={202}
        reportPackages={[makeReportPackage(1, "Construction", 3)]}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Construction, 1 report/notification",
      }),
    );

    expect(
      screen.getByRole("columnheader", { name: "Cond #" }),
    ).toBeInTheDocument();
  });

  it("does not render a group for a phase with no obligations", () => {
    render(
      <ReportsRecurringCard
        projectId={1}
        reportPackages={[makeReportPackage(1, "Construction", 3)]}
      />,
    );
    expect(screen.queryByText(/Closure/)).not.toBeInTheDocument();
  });

  describe("remembering expanded phases", () => {
    beforeEach(() => {
      localStorage.clear();
    });

    const constructionToggle = () =>
      screen.getByRole("button", {
        name: "Construction, 1 report/notification",
      });

    const packages = [
      makeReportPackage(1, ALL_PHASES, 7),
      makeReportPackage(2, "Construction", 3),
    ];

    it("keeps an expanded phase expanded after the card remounts", () => {
      const { unmount } = render(
        <ReportsRecurringCard projectId={101} reportPackages={packages} />,
      );
      fireEvent.click(constructionToggle());
      unmount();

      render(
        <ReportsRecurringCard projectId={101} reportPackages={packages} />,
      );
      expect(constructionToggle()).toHaveAttribute("aria-expanded", "true");
    });

    it("keeps a re-collapsed phase collapsed after the card remounts", () => {
      const { unmount } = render(
        <ReportsRecurringCard projectId={102} reportPackages={packages} />,
      );
      fireEvent.click(constructionToggle());
      fireEvent.click(constructionToggle());
      unmount();

      render(
        <ReportsRecurringCard projectId={102} reportPackages={packages} />,
      );
      expect(constructionToggle()).toHaveAttribute("aria-expanded", "false");
    });

    it("remembers expanded phases separately for each project", () => {
      const { unmount } = render(
        <ReportsRecurringCard projectId={103} reportPackages={packages} />,
      );
      fireEvent.click(constructionToggle());
      unmount();

      render(
        <ReportsRecurringCard projectId={104} reportPackages={packages} />,
      );
      expect(constructionToggle()).toHaveAttribute("aria-expanded", "false");
    });

    it("restores expanded phases after a full page reload", async () => {
      const { unmount } = render(
        <ReportsRecurringCard projectId={105} reportPackages={packages} />,
      );
      fireEvent.click(constructionToggle());
      unmount();

      // Simulate a reload: drop in-memory module state, keep localStorage.
      vi.resetModules();
      const { ReportsRecurringCard: ReloadedCard } =
        await import("./ReportsRecurringCard");
      render(<ReloadedCard projectId={105} reportPackages={packages} />);
      expect(constructionToggle()).toHaveAttribute("aria-expanded", "true");
    });
  });
});

it("keeps the other reports badge at New Submission while verification is pending", () => {
  const pkg = { ...makeReportPackage(1, "Operations", 14), is_other_reports:true,
    other_reports_summary: { report_name:"Dust",submitted_on:"2026-02-10",status:"UPLOADED_BY_EAO",needs_verification:true } };
  render(<ReportsRecurringCard projectId={1} otherReportsProjectId={1} reportPackages={[pkg]} audience="staff" />);
  expect(screen.getByText("New Submission")).toBeVisible();
  for (const text of ["Latest Submission:", "Dust", "2026-02-10"]) {
    expect(screen.getByText(text)).toHaveStyle({fontSize:"14px"});
  }
});
