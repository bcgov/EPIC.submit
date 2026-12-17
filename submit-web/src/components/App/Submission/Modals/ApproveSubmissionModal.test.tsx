import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import dayjs from "dayjs";
import ApproveSubmissionModal from "./ApproveSubmissionModal";

const mockSetClose = vi.fn();
vi.mock("@/components/Shared/Modals/modalStore", () => ({
  useModal: () => ({ setClose: mockSetClose, isLoading: false }),
}));

const defaultProps = {
  onConfirm: vi.fn(),
  onCancel: vi.fn(),
  hasOpenUpdateRequests: false,
  openRequestSectionNames: [],
};

describe("ApproveSubmissionModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("test_renders_updated_title_and_body_copy", () => {
    render(<ApproveSubmissionModal {...defaultProps} />);

    expect(
      screen.getByText(
        "You are confirming this Initial Project Description & Engagement Plan is approved.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This decision will be recorded internally. No further changes can be made to this package after it has been approved.",
      ),
    ).toBeInTheDocument();
    // Title and confirm button both read "Approve Submission"
    expect(
      screen.getAllByText("Approve Submission").length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("test_does_not_render_old_notification_sentence", () => {
    render(<ApproveSubmissionModal {...defaultProps} />);
    expect(
      screen.queryByText(/will be notified that their submission/i),
    ).not.toBeInTheDocument();
  });

  it("test_decision_date_defaults_to_today", () => {
    render(<ApproveSubmissionModal {...defaultProps} />);
    expect(screen.getByRole("spinbutton", { name: "Year" })).toHaveTextContent(dayjs().format("YYYY"));
    expect(screen.getByRole("spinbutton", { name: "Month" })).toHaveTextContent(dayjs().format("MM"));
    expect(screen.getByRole("spinbutton", { name: "Day" })).toHaveTextContent(dayjs().format("DD"));
  });

  it("test_confirm_enabled_with_default_date_and_passes_date", async () => {
    const onConfirm = vi.fn();
    render(<ApproveSubmissionModal {...defaultProps} onConfirm={onConfirm} />);

    const confirmButton = screen.getByRole("button", {
      name: "Approve Submission",
    });
    await waitFor(() => expect(confirmButton).toBeEnabled());

    await userEvent.click(confirmButton);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm.mock.calls[0][0]).toHaveProperty("decisionDate");
  });

  it("test_confirm_disabled_and_error_shown_when_date_cleared", async () => {
    render(<ApproveSubmissionModal {...defaultProps} />);

    await userEvent.click(screen.getByRole("spinbutton", { name: "Year" }));
    await userEvent.keyboard("{Control>}a{/Control}{Backspace}");

    await waitFor(() =>
      expect(screen.getByText("Decision Date is required")).toBeInTheDocument(),
    );
    expect(
      screen.getByRole("button", { name: "Approve Submission" }),
    ).toBeDisabled();
  });

  it("test_renders_alert_modal_when_open_update_requests", () => {
    render(
      <ApproveSubmissionModal
        {...defaultProps}
        hasOpenUpdateRequests
        openRequestSectionNames={["Section A"]}
      />,
    );
    expect(
      screen.getByText("Resolve Update Requests to Proceed"),
    ).toBeInTheDocument();
    expect(screen.getByText("Section A")).toBeInTheDocument();
  });

  describe("acceptance wording", () => {
    it("test_renders_accept_title_body_and_buttons", () => {
      render(<ApproveSubmissionModal {...defaultProps} wording="acceptance" />);

      expect(screen.getAllByText("Accept Submission").length).toBeGreaterThanOrEqual(1);
      expect(
        screen.getByText(
          "You are confirming that this package has been accepted by the appropriate decision maker.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "This decision will be recorded internally. No further changes can be made to this package after it has been accepted.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Confirm Acceptance" }),
      ).toBeInTheDocument();
    });

    it("test_confirm_acceptance_passes_decision_date", async () => {
      const onConfirm = vi.fn();
      render(
        <ApproveSubmissionModal
          {...defaultProps}
          wording="acceptance"
          onConfirm={onConfirm}
        />,
      );

      const confirmButton = screen.getByRole("button", {
        name: "Confirm Acceptance",
      });
      await waitFor(() => expect(confirmButton).toBeEnabled());
      await userEvent.click(confirmButton);

      await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
      expect(onConfirm.mock.calls[0][0]).toHaveProperty("decisionDate");
    });

    it("test_confirm_disabled_and_error_shown_when_date_cleared", async () => {
      render(<ApproveSubmissionModal {...defaultProps} wording="acceptance" />);

      await userEvent.click(screen.getByRole("spinbutton", { name: "Year" }));
      await userEvent.keyboard("{Control>}a{/Control}{Backspace}");

      await waitFor(() =>
        expect(screen.getByText("Decision Date is required")).toBeInTheDocument(),
      );
      expect(
        screen.getByRole("button", { name: "Confirm Acceptance" }),
      ).toBeDisabled();
    });

    it("test_cancel_calls_on_cancel", async () => {
      const onCancel = vi.fn();
      render(
        <ApproveSubmissionModal
          {...defaultProps}
          wording="acceptance"
          onCancel={onCancel}
        />,
      );

      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(onCancel).toHaveBeenCalledTimes(1);
    });
  });
});
