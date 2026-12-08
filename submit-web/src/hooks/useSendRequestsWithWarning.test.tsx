import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, ReactElement } from "react";
import { renderHook } from "@testing-library/react";
import { SubmissionPackage } from "@/models/Package";
import { useSendRequestsWithWarning } from "./useSendRequestsWithWarning";

vi.mock("@/components/App/Submission/Modals/UnverifiedChangesModal", () => ({
  default: () => null,
}));

const buildPackage = (isUpdated: boolean, withWork = true) =>
  ({
    account_project_work: withWork ? { id: 1 } : undefined,
    items: [
      {
        type: { name: "Engagement Plan" },
        submissions: [
          {
            id: 5,
            type: "DOCUMENT",
            status: "SUBMITTED",
            is_updated: isUpdated,
            minor_version: 1,
            submitted_document: { name: "plan.pdf", is_virus_rejected: false },
          },
        ],
      },
    ],
  }) as unknown as SubmissionPackage;

describe("useSendRequestsWithWarning", () => {
  const sendRequests = vi.fn();
  const openModal = vi.fn();
  const closeModal = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setup = (submissionPackage: SubmissionPackage) =>
    renderHook(() =>
      useSendRequestsWithWarning({
        submissionPackage,
        sendRequests,
        openModal,
        closeModal,
      }),
    ).result.current;

  const openedModal = () => openModal.mock.calls[0][0] as ReactElement;

  it("sends right away when no document is unverified", () => {
    setup(buildPackage(false))();

    expect(sendRequests).toHaveBeenCalledTimes(1);
    expect(openModal).not.toHaveBeenCalled();
  });

  it("sends right away for packages without a work link", () => {
    setup(buildPackage(true, false))();

    expect(sendRequests).toHaveBeenCalledTimes(1);
    expect(openModal).not.toHaveBeenCalled();
  });

  it("opens the modal instead of sending when documents are unverified", () => {
    setup(buildPackage(true))();

    expect(openModal).toHaveBeenCalledTimes(1);
    expect(isValidElement(openedModal())).toBe(true);
    expect(sendRequests).not.toHaveBeenCalled();
  });

  it("passes the unverified documents to the modal", () => {
    setup(buildPackage(true))();

    expect(openedModal().props.documents).toEqual([
      {
        submissionId: 5,
        sectionName: "Engagement Plan",
        fileName: "plan.pdf",
        badge: "NEW_DOCUMENT",
        isGeospatial: false,
      },
    ]);
  });

  it("cancel closes the modal without sending", () => {
    setup(buildPackage(true))();

    openedModal().props.onCancel();

    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(sendRequests).not.toHaveBeenCalled();
  });

  it("confirm sends the request", () => {
    setup(buildPackage(true))();

    openedModal().props.onConfirm();

    expect(sendRequests).toHaveBeenCalledTimes(1);
  });

  it("shows the modal again with the updated list after a document is verified", () => {
    setup(buildPackage(true))();
    expect(openedModal().props.documents).toHaveLength(1);

    // Staff verify the document while the modal is closed, then click Send again.
    setup(buildPackage(false))();

    expect(openModal).toHaveBeenCalledTimes(1);
    expect(sendRequests).toHaveBeenCalledTimes(1);
  });
});
