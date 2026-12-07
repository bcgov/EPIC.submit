import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AcknowledgeSubmissionModal from "./AcknowledgeSubmissionModal";
import { SubmissionPackageApprovalType } from "@/models/Package";

const mockSetClose = vi.fn();
vi.mock("@/components/Shared/Modals/modalStore", () => ({
  useModal: () => ({ setClose: mockSetClose, isLoading: false }),
}));

const TYPE_A_BODY =
  "The proponent will receive an automated email confirming the EAO has acknowledged receipt of the submission. Once acknowledged, the proponent will no longer be able to submit additional documents.";

const defaultProps = {
  onConfirm: vi.fn(),
  onCancel: vi.fn(),
  hasOpenUpdateRequests: false,
  openRequestSectionNames: [],
};

describe("AcknowledgeSubmissionModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Type A", () => {
    const typeAProps = {
      ...defaultProps,
      approvalType: SubmissionPackageApprovalType.A,
    };

    it("test_renders_type_a_title_body_and_buttons", () => {
      render(<AcknowledgeSubmissionModal {...typeAProps} />);

      expect(screen.getByText("Acknowledge Submission")).toBeInTheDocument();
      expect(screen.getByText(TYPE_A_BODY)).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Cancel" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Confirm Acknowledgement" }),
      ).toBeInTheDocument();
    });

    it("test_does_not_render_update_request_guidance", () => {
      render(<AcknowledgeSubmissionModal {...typeAProps} />);

      expect(
        screen.queryByText(/send an Update Request/i),
      ).not.toBeInTheDocument();
    });

    it("test_confirm_and_cancel_call_handlers", async () => {
      const onConfirm = vi.fn();
      const onCancel = vi.fn();
      render(
        <AcknowledgeSubmissionModal
          {...typeAProps}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />,
      );

      await userEvent.click(
        screen.getByRole("button", { name: "Confirm Acknowledgement" }),
      );
      expect(onConfirm).toHaveBeenCalledTimes(1);

      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(onCancel).toHaveBeenCalledTimes(1);
    });
  });

  describe.each([
    SubmissionPackageApprovalType.B,
    SubmissionPackageApprovalType.C,
    undefined,
  ])("approval type %s", (approvalType) => {
    it("test_keeps_update_request_guidance", () => {
      render(
        <AcknowledgeSubmissionModal
          {...defaultProps}
          approvalType={approvalType}
        />,
      );

      expect(screen.getByText(TYPE_A_BODY)).toBeInTheDocument();
      expect(
        screen.getByText(/send an Update Request/i),
      ).toBeInTheDocument();
    });
  });

  it("test_open_update_requests_warning_unchanged", () => {
    render(
      <AcknowledgeSubmissionModal
        {...defaultProps}
        approvalType={SubmissionPackageApprovalType.A}
        hasOpenUpdateRequests
        openRequestSectionNames={["Section One"]}
      />,
    );

    expect(screen.getByText("Open Update Requests")).toBeInTheDocument();
    expect(screen.getByText("Section One")).toBeInTheDocument();
  });
});
