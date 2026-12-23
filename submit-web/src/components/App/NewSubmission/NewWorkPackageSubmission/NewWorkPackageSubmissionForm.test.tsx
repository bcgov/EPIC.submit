import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NewWorkPackageSubmissionForm } from "./NewWorkPackageSubmissionForm";

const mockStore = vi.fn();
const mockPackageTypes = vi.fn();
const mockNavigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ projectId: "10" }),
  useNavigate: () => mockNavigate,
}));

vi.mock("@/store/newSubmissionStore", () => ({
  useNewSubmissionStore: () => mockStore(),
}));

vi.mock("@/hooks/api/usePackageTypes", () => ({
  useGetPackageTypesByPhaseId: () => ({ data: mockPackageTypes() }),
}));

const NAME_PLACEHOLDER = /^example: Blueprint/;

const phase = { id: 5, name: "Process Planning", enable_submit: true, is_start: true, is_end: true };

const packageType = (overrides: Record<string, unknown>) => ({
  id: 1,
  name: "Additional Information",
  title: "Additional Information",
  versioning_enabled: false,
  mandatory: false,
  approval_type: "A",
  phases: [phase],
  ...overrides,
});

const setStore = (submissionPackageType: string | null = null) => {
  const setSubmissionPackageType = vi.fn();
  mockStore.mockReturnValue({
    submissionPackageType,
    setSubmissionPackageType,
    mappedPackages: [],
    accountProject: {
      account_project_works: [{ id: 77, work: { current_phase: { id: 5 } } }],
    },
    currentPhase: { id: 5, name: "Process Planning" },
  });
  return setSubmissionPackageType;
};

const selectOption = async (label: string) => {
  fireEvent.mouseDown(screen.getByRole("combobox"));
  const listbox = await screen.findByRole("listbox");
  fireEvent.click(within(listbox).getByText(new RegExp(label)));
};

describe("NewWorkPackageSubmissionForm", () => {
  beforeEach(() => {
    mockStore.mockReset();
    mockPackageTypes.mockReset();
    mockNavigate.mockReset();
  });

  it("shows the name form for a named submission type other than Additional Information", async () => {
    mockPackageTypes.mockReturnValue([
      packageType({
        id: 2,
        name: "Documents related to Process Planning",
        title: "Documents related to Process Planning",
      }),
    ]);
    const setType = setStore();
    // The store value is read on each render, so re-render with the selection applied.
    const { rerender } = render(<NewWorkPackageSubmissionForm onSubmit={vi.fn()} />);
    await selectOption("Documents related to Process Planning");
    expect(setType).toHaveBeenCalledWith("Documents related to Process Planning");
    setStore("Documents related to Process Planning");
    rerender(<NewWorkPackageSubmissionForm onSubmit={vi.fn()} />);
    expect(await screen.findByPlaceholderText(NAME_PLACEHOLDER)).toBeInTheDocument();
  });

  it("does not show the name form for an approval type B package type", async () => {
    mockPackageTypes.mockReturnValue([
      packageType({
        id: 3,
        name: "EA Revised Application",
        title: "EA Revised Application",
        approval_type: "B",
      }),
    ]);
    setStore();
    const { rerender } = render(<NewWorkPackageSubmissionForm onSubmit={vi.fn()} />);
    await selectOption("EA Revised Application");
    setStore("EA Revised Application");
    rerender(<NewWorkPackageSubmissionForm onSubmit={vi.fn()} />);
    expect(screen.queryByPlaceholderText(NAME_PLACEHOLDER)).not.toBeInTheDocument();
  });

  it("creates the package with the selected type and phase, not Additional Information", async () => {
    mockPackageTypes.mockReturnValue([
      packageType({
        id: 2,
        name: "Documents related to Reviews of Information",
        title: "Documents related to Reviews of Information",
      }),
    ]);
    const onSubmit = vi.fn();
    setStore();
    const { rerender } = render(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);
    await selectOption("Documents related to Reviews of Information");
    setStore("Documents related to Reviews of Information");
    rerender(<NewWorkPackageSubmissionForm onSubmit={onSubmit} />);
    fireEvent.change(await screen.findByPlaceholderText(NAME_PLACEHOLDER), {
      target: { value: "  Round 2 documents  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Round 2 documents",
        description: undefined,
        type: "Documents related to Reviews of Information",
        phase_id: 5,
        account_project_work_id: 77,
      }),
    );
  });

  it("does not offer a mandatory package type for creation", async () => {
    mockPackageTypes.mockReturnValue([
      packageType({
        id: 4,
        name: "Documents related to Process Planning",
        title: "Documents related to Process Planning",
        mandatory: true,
      }),
    ]);
    setStore();
    render(<NewWorkPackageSubmissionForm onSubmit={vi.fn()} />);
    fireEvent.mouseDown(screen.getByRole("combobox"));
    expect(screen.queryByText("Documents related to Process Planning")).not.toBeInTheDocument();
  });
});
