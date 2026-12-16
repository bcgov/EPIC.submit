import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { PackageTypesList } from "./PackageTypesList";
import { useGetAdminPackageTypes } from "@/hooks/api/usePackageTypeAdmin";
import { PackageTypeSummary } from "@/models/PackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";

const navigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useGetAdminPackageTypes: vi.fn(),
}));

vi.mock("./ImportPackageTypeDialog", () => ({
  ImportPackageTypeDialog: ({
    open,
    onImported,
  }: {
    open: boolean;
    onImported: (result: { package_type: { id: number | null } }) => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="Import package type">
        <button type="button" onClick={() => onImported({ package_type: { id: 12 } })}>
          Finish import
        </button>
      </div>
    ) : null,
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const mockQuery = vi.mocked(useGetAdminPackageTypes);

const packagePhase = (id: number, name: string, isStart: boolean, isEnd: boolean, enableSubmit = true) => ({
  id,
  name,
  sort_order: id,
  enable_submit: enableSubmit,
  is_start: isStart,
  is_end: isEnd,
});

const row = (overrides: Partial<PackageTypeSummary>): PackageTypeSummary => ({
  id: 1,
  name: "IPD",
  title: "Initial Project Description",
  ea_act_name: "EA Act (2018)",
  work_type_name: "Assessment",
  phases: [packagePhase(1, "Early Engagement", true, true)],
  phase_label: null,
  approval_type: "B",
  versioning_enabled: false,
  mandatory: true,
  success_message: null,
  package_count: 4,
  item_type_count: 3,
  ...overrides,
});

const DPD = row({
  id: 2,
  name: "DPD",
  title: "Detailed Project Description",
  phases: [
    packagePhase(2, "DPD Development", true, false),
    packagePhase(3, "Pre-Decision Review", false, false),
    packagePhase(4, "Readiness Decision", false, true, false),
  ],
  package_count: 0,
  item_type_count: 4,
  mandatory: false,
  versioning_enabled: true,
  approval_type: null,
});
const AMENDMENT = row({
  id: 3,
  name: "Additional Information",
  title: "Additional Information",
  work_type_name: "Amendment",
});
const PHASE_LESS = row({
  id: 4,
  name: "Management Plan",
  title: "Management Plan",
  ea_act_name: null,
  work_type_name: null,
  phases: [],
});

const setData = (data: PackageTypeSummary[], state: Record<string, unknown> = {}) =>
  mockQuery.mockReturnValue({ data, isPending: false, isError: false, ...state } as never);

describe("PackageTypesList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setData([row({}), DPD, AMENDMENT, PHASE_LESS]);
  });

  it("lists every package type with its phases, settings and counts", () => {
    render(<PackageTypesList />);

    const dpdRow = screen.getByText("Detailed Project Description").closest("tr") as HTMLElement;
    expect(within(dpdRow).getByText("DPD Development")).toBeInTheDocument();
    expect(within(dpdRow).getByText("Pre-Decision Review")).toBeInTheDocument();
    expect(within(dpdRow).getByText("Readiness Decision")).toBeInTheDocument();
    expect(within(dpdRow).getByText("EA Act (2018) / Assessment")).toBeInTheDocument();
    expect(within(dpdRow).getByText("None")).toBeInTheDocument();
    expect(within(dpdRow).getByText("Versioned")).toBeInTheDocument();
    expect(within(dpdRow).getByText("4")).toBeInTheDocument();

    const ipdRow = screen.getByText("Initial Project Description").closest("tr") as HTMLElement;
    expect(within(ipdRow).getByText("Type B")).toBeInTheDocument();
    expect(within(ipdRow).getByText("Mandatory")).toBeInTheDocument();
    expect(within(ipdRow).getByText("No versions")).toBeInTheDocument();
    expect(within(ipdRow).getByText("Early Engagement")).toBeInTheDocument();
  });

  it("marks the start and the end phase of a package type and leaves the middle phases unmarked", () => {
    render(<PackageTypesList />);

    const dpdRow = screen.getByText("Detailed Project Description").closest("tr") as HTMLElement;
    const items = within(dpdRow).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "DPD DevelopmentStart",
      "Pre-Decision Review",
      "Readiness DecisionEnd",
    ]);

    const ipdRow = screen.getByText("Initial Project Description").closest("tr") as HTMLElement;
    expect(within(ipdRow).getByText("Start and end")).toBeInTheDocument();
  });

  it("shows phase-less package types without phases", () => {
    render(<PackageTypesList />);

    const planRow = screen.getAllByText("Management Plan")[0].closest("tr") as HTMLElement;
    expect(within(planRow).getByText("No phases")).toBeInTheDocument();
    expect(within(planRow).getByText("Not tied to a work type")).toBeInTheDocument();
  });

  it("shows a Submissions off badge when any phase of the package type does not accept submissions", () => {
    render(<PackageTypesList />);

    expect(screen.getAllByText("Submissions off")).toHaveLength(1);

    // The badge sits in the cell of the package type whose phase is off.
    const cell = screen.getByText("Submissions off").closest("td") as HTMLElement;
    expect(within(cell).getByText("Readiness Decision")).toBeInTheDocument();
  });

  it("filters by search text", () => {
    render(<PackageTypesList />);

    fireEvent.change(screen.getByLabelText("Search package types"), { target: { value: "readiness" } });

    expect(screen.getByText("Detailed Project Description")).toBeInTheDocument();
    expect(screen.queryByText("Initial Project Description")).not.toBeInTheDocument();
  });

  it("filters by work type", () => {
    render(<PackageTypesList />);

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Work type" }));
    fireEvent.click(screen.getByRole("option", { name: "Amendment" }));

    expect(screen.getAllByText("Additional Information").length).toBeGreaterThan(0);
    expect(screen.queryByText("Detailed Project Description")).not.toBeInTheDocument();
  });

  it("opens the package type to edit", () => {
    render(<PackageTypesList />);

    fireEvent.click(screen.getByRole("button", { name: "Edit Detailed Project Description" }));

    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types/2" });
  });

  it("opens the create screen", () => {
    render(<PackageTypesList />);

    fireEvent.click(screen.getByRole("button", { name: "New package type" }));

    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types/new" });
  });

  it("imports a package type and opens it", () => {
    render(<PackageTypesList />);
    expect(screen.queryByRole("dialog", { name: "Import package type" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Import package type" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish import" }));

    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types/12" });
    expect(screen.queryByRole("dialog", { name: "Import package type" })).not.toBeInTheDocument();
  });

  it("shows an empty message when nothing matches", () => {
    render(<PackageTypesList />);

    fireEvent.change(screen.getByLabelText("Search package types"), { target: { value: "zzz" } });

    expect(screen.getByText("No package types match your search or filter.")).toBeInTheDocument();
  });

  it("reports a loading failure", () => {
    setData([], { isError: true });

    render(<PackageTypesList />);

    expect(notify.error).not.toHaveBeenCalled();
    expect(screen.getByText("Package types could not be loaded. Refresh the page to try again.")).toBeInTheDocument();
  });

  it("underlines the Edit link", () => {
    render(<PackageTypesList />);

    expect(screen.getByRole("button", { name: "Edit Detailed Project Description" })).toHaveStyle({
      textDecoration: "underline",
    });
  });
});
