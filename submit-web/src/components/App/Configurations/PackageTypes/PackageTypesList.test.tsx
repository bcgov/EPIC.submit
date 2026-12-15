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

const row = (overrides: Partial<PackageTypeSummary>): PackageTypeSummary => ({
  id: 1,
  name: "IPD",
  title: "Initial Project Description",
  ea_act_name: "EA Act (2018)",
  work_type_name: "Assessment",
  phase_name: "Early Engagement",
  end_phase_name: "Early Engagement",
  start_phase_id: 1,
  end_phase_id: 1,
  start_phase_enable_submit: true,
  end_phase_enable_submit: true,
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
  phase_name: "DPD Development",
  end_phase_name: "Readiness Decision",
  end_phase_enable_submit: false,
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
  phase_name: null,
  end_phase_name: null,
  start_phase_id: null,
  end_phase_id: null,
  start_phase_enable_submit: null,
  end_phase_enable_submit: null,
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
    expect(within(dpdRow).getByText("DPD Development → Readiness Decision")).toBeInTheDocument();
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

  it("shows phase-less package types without a phase range", () => {
    render(<PackageTypesList />);

    const planRow = screen.getAllByText("Management Plan")[0].closest("tr") as HTMLElement;
    expect(within(planRow).getByText("No phase range")).toBeInTheDocument();
    expect(within(planRow).getByText("Not tied to a work type")).toBeInTheDocument();
  });

  it("shows a Submissions off badge when a phase in the range does not accept submissions", () => {
    render(<PackageTypesList />);

    expect(screen.getAllByText("Submissions off")).toHaveLength(1);

    // The badge sits under the phase range, in a column.
    const badge = screen.getByText("Submissions off");
    const cell = badge.closest("td") as HTMLElement;
    expect(within(cell).getByText(/Readiness Decision|Early Engagement|DPD Development/).parentElement).toHaveStyle({
      flexDirection: "column",
    });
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
