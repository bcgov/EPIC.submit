import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { AccountProject } from "@/models/Project";
import { SubmissionPackage, SubmissionPackageType } from "@/models/Package";
import { USER_MANAGEMENT_ROLE } from "@/models/Role";
import { USER_TYPE } from "@/models/User";
import { Role } from "@/models/AccountUser";
import { Project } from "./Project";

const mockUseAccount = vi.fn();
vi.mock("@/store/accountStore", () => ({
  useAccount: () => mockUseAccount(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

// Keep the MP card out of the way; it has its own tests.
const submissionsCardSpy = vi.fn();
vi.mock("./ProjectSubmissionsCard", () => ({
  ProjectSubmissionsCard: (props: { title: string; status: string }) => {
    submissionsCardSpy(props);
    return <div />;
  },
}));

vi.mock("./ManagementPlans/ManagementPlansCard", () => ({
  ManagementPlansCard: () => <div data-testid="mp-card" />,
}));

// Capture the packages passed to the reports card.
const reportsCardSpy = vi.fn();
const reportsCardProjectIdSpy = vi.fn();
vi.mock("./ReportsRecurring/ReportsRecurringCard", () => ({
  ReportsRecurringCard: (props: {
    projectId: number;
    reportPackages: SubmissionPackage[];
    audience?: string;
  }) => {
    reportsCardSpy(props.reportPackages, props.audience);
    reportsCardProjectIdSpy(props.projectId);
    return <div data-testid="reports-card" />;
  },
}));

const makePackage = (id: number, typeName: string): SubmissionPackage =>
  ({
    id,
    name: `Package ${id}`,
    status: [],
    type_id: 1,
    type: { id: 1, name: typeName, versioning_enabled: false, mandatory: false },
    items: [],
    account_project_id: 1,
    update_requests: [],
    all_update_requests: [],
  }) as unknown as SubmissionPackage;

const makeAccountProject = (): AccountProject => ({
  id: 1,
  project_id: 1,
  account_id: 1,
  project: {
    id: 1,
    name: "Cariboo Gold Project",
    proponent_id: 1,
    epic_guid: "guid",
    has_approved_condition: true,
  },
  packages: [
    makePackage(10, SubmissionPackageType.REPORT),
    makePackage(11, SubmissionPackageType.MANAGEMENT_PLAN),
    makePackage(12, SubmissionPackageType.REPORT),
  ],
});

const setAccount = (roles: Role[]) =>
  mockUseAccount.mockReturnValue({
    userType: USER_TYPE.PROPONENT,
    userManagementRoles: roles,
  });

const setStaffAccount = () =>
  mockUseAccount.mockReturnValue({
    userType: USER_TYPE.STAFF,
    roles: ["mp_view"],
    userManagementRoles: [],
  });

const makeStaffAccountProject = (reportIds: number[]): AccountProject => ({
  id: 1,
  project_id: 1,
  account_id: 1,
  project: {
    id: 1,
    name: "Cariboo Gold Project",
    proponent_id: 1,
    epic_guid: "guid",
    has_approved_condition: true,
  },
  packages: [
    makePackage(11, SubmissionPackageType.MANAGEMENT_PLAN),
    ...reportIds.map((id) => makePackage(id, SubmissionPackageType.REPORT)),
  ],
});

const makeEarlyEngagementAccountProject = (): AccountProject => ({
  id: 1,
  project_id: 1,
  account_id: 1,
  project: {
    id: 1,
    name: "Cariboo Gold Project",
    proponent_id: 1,
    epic_guid: "guid",
    // Pre-decision: no approved conditions yet.
    has_approved_condition: false,
  },
  account_project_works: [
    {
      id: 1,
      work_id: 1,
      work: {
        id: 1,
        project_id: 1,
        current_phase: {
          id: 1,
          name: "Early Engagement",
          work_type_id: 1,
          legislated: false,
        },
      },
    },
  ],
  packages: [
    makePackage(10, SubmissionPackageType.REPORT),
    makePackage(12, SubmissionPackageType.REPORT),
  ],
});

const roleWith = (roleName: USER_MANAGEMENT_ROLE): Role =>
  (({
    role_name: roleName
  }) as Role);

describe("Project reports section gating", () => {
  beforeEach(() => {
    reportsCardSpy.mockClear();
  });

  it("renders the reports section for an allowed role", () => {
    setAccount([roleWith(USER_MANAGEMENT_ROLE.PROJECT_ADMIN)]);
    render(<Project accountProject={makeAccountProject()} />);
    expect(screen.getByTestId("reports-card")).toBeInTheDocument();
  });

  it("feeds only Report-type packages to the reports section", () => {
    setAccount([roleWith(USER_MANAGEMENT_ROLE.ACCOUNT_PRIMARY_ADMIN)]);
    render(<Project accountProject={makeAccountProject()} />);
    const passed = reportsCardSpy.mock.calls[0][0] as SubmissionPackage[];
    expect(passed.map((p) => p.id)).toEqual([10, 12]);
  });

  it("passes the project id (not the account project id) to the reports section", () => {
    setAccount([roleWith(USER_MANAGEMENT_ROLE.PROJECT_ADMIN)]);
    const accountProject = makeAccountProject();
    accountProject.project.id = 4242;
    render(<Project accountProject={accountProject} />);
    expect(reportsCardProjectIdSpy).toHaveBeenCalledWith(4242);
  });

  it("hides the reports section for Collaborator - Specific Submissions", () => {
    setAccount([roleWith(USER_MANAGEMENT_ROLE.SPECIFIC_SUBMISSION_CONTRIBUTOR)]);
    render(<Project accountProject={makeAccountProject()} />);
    expect(screen.queryByTestId("reports-card")).not.toBeInTheDocument();
  });

  it("renders the reports section with staff audience when a staff project has report packages", () => {
    setStaffAccount();
    render(<Project accountProject={makeStaffAccountProject([10, 12])} />);
    expect(screen.getByTestId("reports-card")).toBeInTheDocument();
    expect(reportsCardSpy).toHaveBeenCalledWith(expect.anything(), "staff");
  });

  it("hides the reports section for a staff project with no report packages", () => {
    setStaffAccount();
    render(<Project accountProject={makeStaffAccountProject([])} />);
    expect(screen.queryByTestId("reports-card")).not.toBeInTheDocument();
  });

  it("hides the reports section for an Early Engagement project even for an allowed role", () => {
    setAccount([roleWith(USER_MANAGEMENT_ROLE.PROJECT_ADMIN)]);
    render(<Project accountProject={makeEarlyEngagementAccountProject()} />);
    expect(screen.queryByTestId("reports-card")).not.toBeInTheDocument();
  });

  it("hides the reports section for an Early Engagement staff project with report packages", () => {
    setStaffAccount();
    render(<Project accountProject={makeEarlyEngagementAccountProject()} />);
    expect(screen.queryByTestId("reports-card")).not.toBeInTheDocument();
  });
});

describe("Project management plan section gating", () => {
  const makeProjectWithoutManagementPlans = (
    hasApprovedCondition: boolean,
  ): AccountProject => ({
    id: 1,
    project_id: 1,
    account_id: 1,
    project: {
      id: 1,
      name: "Cariboo Gold Project",
      proponent_id: 1,
      epic_guid: "guid",
      has_approved_condition: hasApprovedCondition,
    },
    packages: [makePackage(10, SubmissionPackageType.REPORT)],
  });

  it("shows the management plan container for a proponent project with an approved condition and no management plans", () => {
    setAccount([roleWith(USER_MANAGEMENT_ROLE.PROJECT_ADMIN)]);
    render(<Project accountProject={makeProjectWithoutManagementPlans(true)} />);
    expect(screen.getByTestId("mp-card")).toBeInTheDocument();
  });

  it("shows the management plan container for a staff project with an approved condition and no management plans", () => {
    setStaffAccount();
    render(<Project accountProject={makeProjectWithoutManagementPlans(true)} />);
    expect(screen.getByTestId("mp-card")).toBeInTheDocument();
  });

  it("hides the management plan container for a staff project without an approved condition", () => {
    setStaffAccount();
    render(<Project accountProject={makeProjectWithoutManagementPlans(false)} />);
    expect(screen.queryByTestId("mp-card")).not.toBeInTheDocument();
  });

  it("hides the management plan container for a proponent project without an approved condition", () => {
    setAccount([roleWith(USER_MANAGEMENT_ROLE.PROJECT_ADMIN)]);
    render(<Project accountProject={makeProjectWithoutManagementPlans(false)} />);
    expect(screen.queryByTestId("mp-card")).not.toBeInTheDocument();
  });
});

describe("Project work card status text", () => {
  const makeWorkProject = (phaseLabel?: string | null): AccountProject => {
    const project = makeEarlyEngagementAccountProject();
    project.account_project_works![0].work.phase_label = phaseLabel;
    return project;
  };

  beforeEach(() => {
    submissionsCardSpy.mockClear();
    setAccount([roleWith(USER_MANAGEMENT_ROLE.PROJECT_ADMIN)]);
  });

  const workCardStatus = () =>
    submissionsCardSpy.mock.calls
      .map(([props]) => props)
      .find((props) => props.title !== "Management Plans & Related Documents")
      ?.status;

  it("shows the submission phase label when the work has one", () => {
    render(<Project accountProject={makeWorkProject("Pre-EA/Early Engagement")} />);
    expect(workCardStatus()).toBe(
      "Submitting documents for Pre-EA/Early Engagement",
    );
  });

  it("falls back to the phase name when the work has no label", () => {
    render(<Project accountProject={makeWorkProject(null)} />);
    expect(workCardStatus()).toBe("Early Engagement");
  });
});

describe("Project work cards per phase", () => {
  const allCards = () =>
    submissionsCardSpy.mock.calls
      .map(([props]) => props)
      .filter((props) => props.title !== "Management Plans & Related Documents");

  beforeEach(() => {
    submissionsCardSpy.mockClear();
    setAccount([roleWith(USER_MANAGEMENT_ROLE.PROJECT_ADMIN)]);
  });

  const withTypePhases = (
    pkg: SubmissionPackage,
    phases: { id: number; name: string; sort_order: number }[],
    phase_label: string,
  ) => {
    pkg.type = { ...pkg.type, phases, phase_label } as typeof pkg.type;
    return pkg;
  };

  const makeTwoPhaseProject = (): AccountProject => {
    const project = makeEarlyEngagementAccountProject();
    const apw = project.account_project_works![0];
    apw.work.current_phase_id = 3;
    apw.work.current_phase = {
      id: 3,
      name: "DPD",
      sort_order: 3,
      work_type_id: 1,
      legislated: false,
    };
    apw.work.phase_label = "DPD/Readiness Decision";
    apw.work.awaiting_phase_name = "Readiness Decision";
    apw.work.accepts_submissions = true;
    apw.archived_phase_sort_orders = [1];
    apw.has_archived_packages = true;
    const oldPackage = withTypePhases(
      makePackage(20, SubmissionPackageType.IPD),
      [
        { id: 1, name: "Pre-EA", sort_order: 1 },
        { id: 2, name: "Early Engagement", sort_order: 2 },
      ],
      "Pre-EA/Early Engagement",
    );
    oldPackage.account_project_work = { id: 1 } as never;
    const newPackage = withTypePhases(
      makePackage(21, SubmissionPackageType.IPD),
      [
        { id: 3, name: "DPD", sort_order: 3 },
        { id: 4, name: "Readiness Decision", sort_order: 4 },
      ],
      "DPD/Readiness Decision",
    );
    newPackage.account_project_work = { id: 1 } as never;
    project.packages = [oldPackage, newPackage];
    return project;
  };

  it("renders one card for a work whose packages are all in the current phase", () => {
    render(<Project accountProject={makeEarlyEngagementAccountProject()} />);

    expect(allCards()).toHaveLength(1);
    expect(allCards()[0]).toMatchObject({
      hasArchivedPackages: false,
      hideNewSubmission: false,
    });
  });

  it("renders an earlier-phase card above the current card when an old package lingers", () => {
    render(<Project accountProject={makeTwoPhaseProject()} />);

    const [earlier, current] = allCards();
    expect(allCards()).toHaveLength(2);
    expect(earlier.status).toBe(
      "Submitting documents for Pre-EA/Early Engagement",
    );
    expect(earlier.packages.map((pkg: SubmissionPackage) => pkg.id)).toEqual([20]);
    expect(current.status).toBe("Submitting documents for DPD/Readiness Decision");
    expect(current.packages.map((pkg: SubmissionPackage) => pkg.id)).toEqual([21]);
  });

  it("hides New Submission and both banners on the earlier-phase card", () => {
    render(<Project accountProject={makeTwoPhaseProject()} />);

    expect(allCards()[0]).toMatchObject({
      hideNewSubmission: true,
      hasArchivedPackages: false,
    });
    expect(allCards()[0].awaitingPhaseName).toBeUndefined();
  });

  it("gives the current card the yellow banner and the blue banner from earlier archived documents", () => {
    render(<Project accountProject={makeTwoPhaseProject()} />);

    expect(allCards()[1]).toMatchObject({
      awaitingPhaseName: "Readiness Decision",
      hasArchivedPackages: true,
      hideNewSubmission: false,
    });
  });

  it("gives the blue banner to a later-phase card only when archived documents are earlier than its phase", () => {
    const project = makeTwoPhaseProject();
    project.account_project_works![0].archived_phase_sort_orders = [3];

    render(<Project accountProject={project} />);

    expect(allCards()[1].hasArchivedPackages).toBe(false);
  });

  it("flags a current phase without a package type as having no submissions open", () => {
    const project = makeEarlyEngagementAccountProject();
    project.account_project_works![0].work.accepts_submissions = false;
    project.packages = [];

    render(<Project accountProject={project} />);

    expect(allCards()[0].noSubmissionsOpen).toBe(true);
  });
});
