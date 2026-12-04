import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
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

    expect(screen.getByText("Enable submissions for Readiness Decision?")).toBeInTheDocument();
    expect(screen.getByText(/3 works currently in this phase become eligible for onboarding/)).toBeInTheDocument();
    expect(screen.getByText(/1 package type configured for this phase are offered/)).toBeInTheDocument();
    expect(screen.getByText(/next phase sync/)).toBeInTheDocument();
  });

  it("explains what turning a phase off does and that packages are kept", () => {
    renderDialog(false);

    expect(screen.getByText("Turn off submissions for Readiness Decision?")).toBeInTheDocument();
    expect(screen.getByText(/stop being offered, and 3 works currently in it/)).toBeInTheDocument();
    expect(screen.getByText("Packages that already exist are kept.")).toBeInTheDocument();
  });

  it("uses the singular for a single work and the plural for several package types", () => {
    renderDialog(true, vi.fn(), { ...phase, work_count: 1, package_type_count: 2 });

    expect(screen.getByText(/1 work currently in this phase/)).toBeInTheDocument();
    expect(screen.getByText(/2 package types configured/)).toBeInTheDocument();
  });

  it("enables the phase on confirmation and closes", () => {
    const onClose = vi.fn();
    renderDialog(true, onClose);

    fireEvent.click(screen.getByRole("button", { name: "Enable submissions" }));

    const [variables, callbacks] = mutate.mock.calls[0];
    expect(variables).toEqual({ phaseId: 8, enableSubmit: true });
    callbacks.onSuccess();
    expect(notify.success).toHaveBeenCalledWith("Submissions enabled for Readiness Decision");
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
    fireEvent.click(screen.getByRole("button", { name: "Enable submissions" }));

    mutate.mock.calls[0][1].onError(new Error("x"));

    expect(notify.error).toHaveBeenCalledWith("Failed to update the phase");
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
