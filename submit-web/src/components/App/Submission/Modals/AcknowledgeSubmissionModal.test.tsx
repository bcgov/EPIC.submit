import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AcknowledgeSubmissionModal from "./AcknowledgeSubmissionModal";

const mockSetClose = vi.fn();
vi.mock("@/components/Shared/Modals/modalStore", () => ({
  useModal: () => ({ setClose: mockSetClose, isLoading: false }),
}));

const EMAIL_BODY =
  "The proponent will receive an automated email confirming the EAO has acknowledged receipt of the submission. Once acknowledged, the proponent will no longer be able to submit additional documents.";
const SEND_BEFORE_BODY =
  "If you need to allow the proponent to resubmit some documents, send an Update Request before acknowledging the submission.";
const WARNING_SENTENCE =
  "The following sections have open update requests: Section One, Section Two. Acknowledging the submission will withdraw these requests, and the proponent will no longer be able to submit documents for them.";
const TYPE_C_OPEN_REQUESTS_BODY =
  "The proponent will receive an email acknowledging receipt of the submission, but the package will remain open until all open update requests are either withdrawn or until documents are resubmitted and acknowledged.";

const defaultProps = {
  onConfirm: vi.fn(),
  onCancel: vi.fn(),
  hasOpenUpdateRequests: false,
  openRequestSectionNames: [],
  closesUpdateRequests: true,
};

/** Match an element by its full text, even when part of it is wrapped in <strong>. */
const byFullText = (text: string) => (_: string, element: Element | null) =>
  element?.tagName === "P" && element.textContent === text;

describe("AcknowledgeSubmissionModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Type A and B (closes update requests)", () => {
    it("test_renders_title_body_and_buttons", () => {
      render(<AcknowledgeSubmissionModal {...defaultProps} />);

      expect(screen.getByText("Acknowledge Submission")).toBeInTheDocument();
      expect(screen.getByText(EMAIL_BODY)).toBeInTheDocument();
      expect(screen.getByText(SEND_BEFORE_BODY)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Confirm Acknowledgement" }),
      ).toBeInTheDocument();
    });

    it("test_hides_warning_without_open_requests", () => {
      render(<AcknowledgeSubmissionModal {...defaultProps} />);

      expect(screen.queryByText("Open Update Requests")).not.toBeInTheDocument();
    });

    it("test_warning_says_requests_will_be_withdrawn", () => {
      render(
        <AcknowledgeSubmissionModal
          {...defaultProps}
          hasOpenUpdateRequests
          openRequestSectionNames={["Section One", "Section Two"]}
        />,
      );

      expect(screen.getByText("Open Update Requests")).toBeInTheDocument();
      expect(screen.getByText(byFullText(WARNING_SENTENCE))).toBeInTheDocument();
      expect(screen.getByText("Section One").tagName).toBe("STRONG");
      expect(screen.getByText("Section Two").tagName).toBe("STRONG");
      expect(screen.getByText(EMAIL_BODY)).toBeInTheDocument();
      expect(screen.getByText(SEND_BEFORE_BODY)).toBeInTheDocument();
      expect(screen.queryByText(TYPE_C_OPEN_REQUESTS_BODY)).not.toBeInTheDocument();
    });

    it("test_confirm_calls_on_confirm", async () => {
      const onConfirm = vi.fn();
      const onCancel = vi.fn();
      render(
        <AcknowledgeSubmissionModal {...defaultProps} onConfirm={onConfirm} onCancel={onCancel} />,
      );

      await userEvent.click(screen.getByRole("button", { name: "Confirm Acknowledgement" }));

      expect(onConfirm).toHaveBeenCalledTimes(1);
      expect(onCancel).not.toHaveBeenCalled();
    });

    it("test_cancel_calls_on_cancel_only", async () => {
      const onConfirm = vi.fn();
      const onCancel = vi.fn();
      render(
        <AcknowledgeSubmissionModal {...defaultProps} onConfirm={onConfirm} onCancel={onCancel} />,
      );

      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(onCancel).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();
    });
  });

  describe("Type C (keeps update requests open)", () => {
    const typeCProps = { ...defaultProps, closesUpdateRequests: false };

    it("test_keeps_before_or_after_guidance", () => {
      render(<AcknowledgeSubmissionModal {...typeCProps} />);

      expect(screen.getByText(EMAIL_BODY)).toBeInTheDocument();
      expect(screen.getByText(/before or after acknowledging/i)).toBeInTheDocument();
    });

    it("test_keeps_open_requests_wording", () => {
      render(
        <AcknowledgeSubmissionModal
          {...typeCProps}
          hasOpenUpdateRequests
          openRequestSectionNames={["Section One"]}
        />,
      );

      expect(screen.getByText("Open Update Requests")).toBeInTheDocument();
      expect(screen.getByText("Section One")).toBeInTheDocument();
      expect(screen.getByText(TYPE_C_OPEN_REQUESTS_BODY)).toBeInTheDocument();
      expect(screen.queryByText(/will withdraw these requests/i)).not.toBeInTheDocument();
    });
  });
});
