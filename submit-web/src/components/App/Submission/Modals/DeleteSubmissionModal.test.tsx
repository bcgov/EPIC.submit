import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeleteSubmissionModal from "./DeleteSubmissionModal";

vi.mock("@/components/Shared/Modals/modalStore", () => ({
  useModal: () => ({ setClose: vi.fn(), isLoading: false }),
}));

const onConfirm = vi.fn();
const onCancel = vi.fn();

const renderModal = () =>
  render(
    <DeleteSubmissionModal
      submissionName="Additional Information 1"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );

describe("DeleteSubmissionModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the delete title", () => {
    renderModal();
    expect(screen.getByText("Delete this submission?")).toBeInTheDocument();
  });

  it("names the submission in the body", () => {
    renderModal();
    expect(
      screen.getByText(
        "Additional Information 1 and its documents will be deleted. This cannot be undone.",
      ),
    ).toBeInTheDocument();
  });

  it("confirms on Delete", async () => {
    renderModal();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels on Cancel", async () => {
    renderModal();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
