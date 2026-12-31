import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { PhaseSubmitDialog } from "./PhaseSubmitDialog";
import { useUpdatePhaseSubmit } from "@/hooks/api/usePhaseAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";

vi.mock("@/hooks/api/usePhaseAdmin", () => ({
  useUpdatePhaseSubmit: vi.fn(),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const mutate = vi.fn();
const phase = { id: 8, label: "Readiness Decision", work_count: 3, package_type_count: 1 };

const renderDialog = (enable: boolean, onClose = vi.fn(), target = phase) =>
  render(<PhaseSubmitDialog open phase={target} enable={enable} onClose={onClose} />);

describe("PhaseSubmitDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useUpdatePhaseSubmit).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("explains what enabling a phase does, with the counts", () => {
    renderDialog(true);

    expect(screen.getByText("Turn on submissions for Readiness Decision?")).toBeInTheDocument();
    expect(screen.getByText(/3 works in this phase can be onboarded to EPIC.submit/)).toBeInTheDocument();
    expect(screen.getByText(/create the 1 package type set up for this phase/)).toBeInTheDocument();
    expect(screen.getByText(/next time EPIC.submit updates from EPIC.track/)).toBeInTheDocument();
  });

  it("explains what turning a phase off does and that packages are kept", () => {
    renderDialog(false);

    expect(screen.getByText("Turn off submissions for Readiness Decision?")).toBeInTheDocument();
    expect(screen.getByText(/no longer create the 1 package type set up for this phase, and the 3 works in it can no longer be onboarded/)).toBeInTheDocument();
    expect(screen.getByText("Works already onboarded and packages already created stay.")).toBeInTheDocument();
  });

  it("uses the singular for a single work and the plural for several package types", () => {
    renderDialog(true, vi.fn(), { ...phase, work_count: 1, package_type_count: 2 });

    expect(screen.getByText(/1 work in this phase can be onboarded/)).toBeInTheDocument();
    expect(screen.getByText(/create the 2 package types set up/)).toBeInTheDocument();
  });

  it("enables the phase on confirmation and closes", () => {
    const onClose = vi.fn();
    renderDialog(true, onClose);

    fireEvent.click(screen.getByRole("button", { name: "Turn on submissions" }));

    const [variables, callbacks] = mutate.mock.calls[0];
    expect(variables).toEqual({ phaseId: 8, enableSubmit: true });
    callbacks.onSuccess();
    expect(notify.success).toHaveBeenCalledWith("Submissions turned on for Readiness Decision");
    expect(onClose).toHaveBeenCalled();
  });

  it("turns the phase off on confirmation", () => {
    const onClose = vi.fn();
    renderDialog(false, onClose);

    fireEvent.click(screen.getByRole("button", { name: "Turn off submissions" }));

    const [variables, callbacks] = mutate.mock.calls[0];
    expect(variables).toEqual({ phaseId: 8, enableSubmit: false });
    callbacks.onSuccess();
    expect(notify.success).toHaveBeenCalledWith("Submissions turned off for Readiness Decision");
  });

  it("keeps the dialog open and shows the error when the update fails", () => {
    const onClose = vi.fn();
    renderDialog(true, onClose);
    fireEvent.click(screen.getByRole("button", { name: "Turn on submissions" }));

    act(() => mutate.mock.calls[0][1].onError(new Error("x")));
    expect(screen.getByRole("alert")).toHaveTextContent("Failed to update the phase");

    expect(notify.error).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("changes nothing when cancelled", () => {
    const onClose = vi.fn();
    renderDialog(true, onClose);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(mutate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
