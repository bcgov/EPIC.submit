import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PackageType,
  PackageTypePhase,
  SubmissionPackageType,
} from "@/models/Package";
import { getPackageTypeKey } from "@/utils/packageTypeKey";
import { NewWorkPackageSubmissionForm } from "./NewWorkPackageSubmissionForm";

const mockNavigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mockNavigate,
  useParams: () => ({ projectId: "7" }),
}));

const mockStore = vi.fn();
vi.mock("@/store/newSubmissionStore", () => ({
  useNewSubmissionStore: () => mockStore(),
}));

const mockPackageTypes = vi.fn();
vi.mock("@/hooks/api/usePackageTypes", () => ({
  useGetPackageTypesByPhaseId: () => ({ data: mockPackageTypes() }),
}));

vi.mock("./AdditionalInformationForm", () => ({
  AdditionalInformationForm: () => <div data-testid="additional-info-form" />,
}));

const buildPhases = (...ids: number[]): PackageTypePhase[] =>
  ids.map((id, index) => ({
    id,
    name: `Phase ${id}`,
    enable_submit: true,
    is_start: index === 0,
    is_end: index === ids.length - 1,
  }));

const buildType = (overrides: Partial<PackageType>): PackageType => ({
  id: 1,
  name: SubmissionPackageType.IPD,
  title: "Initial Project Description",
  versioning_enabled: true,
  mandatory: false,
  phases: buildPhases(1, 2),
  ...overrides,
});

// Same name, different phase ranges
const firstIpd = buildType({
  id: 1,
  title: "IPD (first range)",
  phases: buildPhases(1, 2),
});
const secondIpd = buildType({
  id: 2,
  title: "IPD (second range)",
  phases: buildPhases(3, 4, 5),
});

const setStore = (overrides = {}) => {
  // The mocked store keeps the selected type like the real zustand store does
  const state = {
    submissionPackageType: null as SubmissionPackageType | null,
    setSubmissionPackageType: vi.fn((value: SubmissionPackageType | null) => {
      state.submissionPackageType = value;
    }),
    mappedPackages: [],
    accountProject: {
      account_project_works: [
        { id: 55, work: { current_phase: { id: 9 } } },
      ],
    },
    currentPhase: { id: 9 },
    ...overrides,
  };
  mockStore.mockImplementation(() => state);
  return state;
};

const choose = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(screen.getByRole("combobox"));
  await user.click(
    within(screen.getByRole("listbox")).getByText(name, { exact: false }),
  );
};

describe("NewWorkPackageSubmissionForm", () => {
  const onSubmit = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockPackageTypes.mockReturnValue([firstIpd, secondIpd]);
  });

  it("offers each same-name package type as its own option", async () => {
    setStore();
    const user = userEvent.setup();
    render(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);

    await user.click(screen.getByRole("combobox"));

    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(
      options
        .map((option) => option.textContent)
        .filter((text) => text?.startsWith("•")),
    ).toEqual(["• IPD (first range)", "• IPD (second range)"]);
  });

  it("creates the package on the selected row and posts the work's current phase", async () => {
    setStore();
    const user = userEvent.setup();
    render(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);

    await choose(user, "IPD (second range)");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(onSubmit).toHaveBeenCalledWith({
      name: "IPD (second range)",
      description: undefined,
      type: SubmissionPackageType.IPD,
      phase_id: 9,
      account_project_work_id: 55,
    });
  });

  it("lists an existing package only under its own package type", async () => {
    setStore({
      mappedPackages: [
        {
          value: SubmissionPackageType.IPD,
          typeKey: getPackageTypeKey(firstIpd),
          label: "My IPD",
          id: 301,
        },
      ],
    });
    const user = userEvent.setup();
    render(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);

    await user.click(screen.getByRole("combobox"));

    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    const existing = options.filter((option) =>
      option.textContent?.includes("My IPD"),
    );
    expect(existing).toHaveLength(1);
    expect(existing[0]).toHaveTextContent("IPD (first range) - My IPD");
  });

  it("opens an existing package instead of creating one", async () => {
    setStore({
      mappedPackages: [
        {
          value: SubmissionPackageType.IPD,
          typeKey: getPackageTypeKey(firstIpd),
          label: "My IPD",
          id: 301,
        },
      ],
    });
    const user = userEvent.setup();
    render(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);

    await choose(user, "My IPD");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith({
      to: "/proponent/projects/7/submission-packages/301",
    });
  });

  it("posts no phase for a phase-less package type", async () => {
    mockPackageTypes.mockReturnValue([
      buildType({
        id: 8,
        name: SubmissionPackageType.REPORT,
        title: "Report",
        phases: [],
      }),
    ]);
    setStore();
    const user = userEvent.setup();
    render(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);

    await choose(user, "Report");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: SubmissionPackageType.REPORT,
        phase_id: undefined,
      }),
    );
  });

  it("does not list mandatory package types or their existing packages", async () => {
    const mandatoryType = buildType({
      id: 20,
      name: SubmissionPackageType.REPORT,
      title: "Mandatory Report",
      mandatory: true,
      phases: [],
    });
    mockPackageTypes.mockReturnValue([firstIpd, mandatoryType]);
    setStore({
      mappedPackages: [
        {
          value: SubmissionPackageType.REPORT,
          typeKey: getPackageTypeKey(mandatoryType),
          label: "Mandatory Report",
          id: 401,
        },
      ],
    });
    const user = userEvent.setup();
    render(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);

    await user.click(screen.getByRole("combobox"));

    const listbox = within(screen.getByRole("listbox"));
    expect(listbox.queryByText("Mandatory Report", { exact: false })).toBeNull();
    expect(listbox.getByText("IPD (first range)", { exact: false })).toBeInTheDocument();
  });

  it("asks the proponent to select a submission before continuing", async () => {
    setStore();
    const user = userEvent.setup();
    render(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Please select a submission.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
