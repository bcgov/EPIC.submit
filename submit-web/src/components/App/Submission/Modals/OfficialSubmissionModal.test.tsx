import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OfficialSubmissionModal from "./OfficialSubmissionModal";

vi.mock("@/components/Shared/Modals/modalStore", () => ({
  useModal: () => ({ setClose: vi.fn(), isLoading: false }),
}));

const onConfirm = vi.fn();
const onCancel = vi.fn();

const renderModal = () =>
  render(
    <OfficialSubmissionModal
      packageName="Detailed Project Description"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );

describe("OfficialSubmissionModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("names the package in the title", () => {
    renderModal();
    expect(
      screen.getByText("Submit your official Detailed Project Description"),
    ).toBeInTheDocument();
  });

  it("tells the proponent this is not a draft and where drafts go", () => {
    renderModal();
    expect(
      screen.getByText(
        "You are submitting your official Detailed Project Description to the EAO. This is not a draft. If you want the EAO to review a draft first, cancel and send it as an Additional Information submission.",
      ),
    ).toBeInTheDocument();
  });

  it("confirms the submission on Submit Official Package", async () => {
    renderModal();
    await userEvent.click(
      screen.getByRole("button", { name: "Submit Official Package" }),
    );
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels without submitting on Cancel", async () => {
    renderModal();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
