import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { PhasesList } from "./PhasesList";
import { useGetAdminPhases } from "@/hooks/api/usePhaseAdmin";
import { AdminPhase } from "@/models/PackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";

vi.mock("@/hooks/api/usePhaseAdmin", () => ({
  useGetAdminPhases: vi.fn(),
  useUpdatePhaseSubmit: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const mockQuery = vi.mocked(useGetAdminPhases);

const phase = (overrides: Partial<AdminPhase>): AdminPhase => ({
  id: 1,
  name: "Early Engagement",
  display_name: null,
  label: "Early Engagement",
  ea_act_name: "EA Act (2018)",
  work_type_name: "Assessment",
  sort_order: 1,
  enable_submit: true,
  work_count: 5,
  package_type_count: 2,
  ...overrides,
});

const EARLY = phase({});
const READINESS = phase({
  id: 2,
  name: "Readiness Decision",
  label: "Readiness Decision",
  enable_submit: false,
  work_count: 0,
  package_type_count: 1,
});
const AMENDMENT = phase({ id: 3, name: "Amendment Review", label: "Amendment Review", work_type_name: "Amendment" });

const setData = (data: AdminPhase[], state: Record<string, unknown> = {}) =>
  mockQuery.mockReturnValue({ data, isPending: false, isError: false, ...state } as never);

describe("PhasesList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setData([EARLY, READINESS, AMENDMENT]);
  });

  it("lists phases with what depends on them and their state", () => {
    render(<PhasesList />);

    const readinessRow = screen.getByText("Readiness Decision").closest("tr") as HTMLElement;
    expect(within(readinessRow).getByText("EA Act (2018)")).toBeInTheDocument();
    expect(within(readinessRow).getByText("Off")).toBeInTheDocument();
    expect(within(readinessRow).getByRole("switch", { name: "Submissions for Readiness Decision, Assessment" })).not.toBeChecked();

    const earlyRow = screen.getByText("Early Engagement").closest("tr") as HTMLElement;
    expect(within(earlyRow).getByText("5")).toBeInTheDocument();
    expect(within(earlyRow).getByText("On")).toBeInTheDocument();
    expect(within(earlyRow).getByRole("switch", { name: "Submissions for Early Engagement, Assessment" })).toBeChecked();
  });

  it("asks for confirmation before enabling a phase and does not change the switch itself", () => {
    render(<PhasesList />);

    fireEvent.click(screen.getByRole("switch", { name: "Submissions for Readiness Decision, Assessment" }));

    expect(screen.getByText("Turn on submissions for Readiness Decision?")).toBeInTheDocument();
    // The page behind the dialog is hidden from the accessibility tree while it is open.
    expect(screen.getByRole("switch", { name: "Submissions for Readiness Decision, Assessment", hidden: true })).not.toBeChecked();
  });

  it("asks for confirmation before turning a phase off", () => {
    render(<PhasesList />);

    fireEvent.click(screen.getByRole("switch", { name: "Submissions for Early Engagement, Assessment" }));

    expect(screen.getByText("Turn off submissions for Early Engagement?")).toBeInTheDocument();
  });

  it("closes the dialog when cancelled", () => {
    render(<PhasesList />);
    fireEvent.click(screen.getByRole("switch", { name: "Submissions for Readiness Decision, Assessment" }));

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Turn on submissions for Readiness Decision?")).not.toBeInTheDocument();
  });

  it("filters by search text", () => {
    render(<PhasesList />);

    fireEvent.change(screen.getByLabelText("Search phases"), { target: { value: "readiness" } });

    expect(screen.getByText("Readiness Decision")).toBeInTheDocument();
    expect(screen.queryByText("Early Engagement")).not.toBeInTheDocument();
  });

  it("filters by work type", () => {
    render(<PhasesList />);

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Work type" }));
    fireEvent.click(screen.getByRole("option", { name: "Amendment" }));

    expect(screen.getByText("Amendment Review")).toBeInTheDocument();
    expect(screen.queryByText("Early Engagement")).not.toBeInTheDocument();
  });

  it("filters to phases that do not accept submissions yet", () => {
    render(<PhasesList />);

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Submissions" }));
    fireEvent.click(screen.getByRole("option", { name: "Off" }));

    expect(screen.getByText("Readiness Decision")).toBeInTheDocument();
    expect(screen.queryByText("Early Engagement")).not.toBeInTheDocument();
  });

  it("filters to enabled phases", () => {
    render(<PhasesList />);

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Submissions" }));
    fireEvent.click(screen.getByRole("option", { name: "On" }));

    expect(screen.queryByText("Readiness Decision")).not.toBeInTheDocument();
    expect(screen.getByText("Early Engagement")).toBeInTheDocument();
  });

  it("shows an empty message when nothing matches", () => {
    render(<PhasesList />);

    fireEvent.change(screen.getByLabelText("Search phases"), { target: { value: "zzz" } });

    expect(screen.getByText("No phases match your search or filters.")).toBeInTheDocument();
  });

  it("reports a loading failure", () => {
    setData([], { isError: true });

    render(<PhasesList />);

    expect(notify.error).not.toHaveBeenCalled();
    expect(screen.getByText("Phases could not be loaded. Refresh the page to try again.")).toBeInTheDocument();
  });
});
