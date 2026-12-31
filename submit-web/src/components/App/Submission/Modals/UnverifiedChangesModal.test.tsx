import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import UnverifiedChangesModal from "./UnverifiedChangesModal";
import { UnverifiedChange } from "@/utils/unverifiedChanges";

vi.mock("@/components/Shared/Modals/modalStore", () => ({
  useModal: () => ({ setClose: vi.fn(), isLoading: false }),
}));

const documents: UnverifiedChange[] = [
  {
    submissionId: 1,
    sectionName: "Engagement Plan",
    fileName: "plan.pdf",
    badge: "NEW_DOCUMENT",
    isGeospatial: false,
  },
  {
    submissionId: 2,
    sectionName: "Geospatial Information",
    fileName: "site.zip",
    badge: "NEW_VERSION",
    isGeospatial: true,
  },
];

describe("UnverifiedChangesModal", () => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the title and the document count", () => {
    render(
      <UnverifiedChangesModal
        documents={documents}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByText("Unverified Changes")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The proponent has submitted 2 new or replaced documents that have not been verified yet. They may already include the changes you are requesting.",
      ),
    ).toBeInTheDocument();
  });

  it("lists each document with its section, file name and badge", () => {
    render(
      <UnverifiedChangesModal
        documents={documents}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByText("Engagement Plan")).toBeInTheDocument();
    expect(screen.getByText("plan.pdf")).toBeInTheDocument();
    expect(screen.getByText("New Document")).toBeInTheDocument();
    expect(screen.getByText("Geospatial Information")).toBeInTheDocument();
    expect(screen.getByText("site.zip")).toBeInTheDocument();
    expect(screen.getByText("New Version")).toBeInTheDocument();
  });

  it("calls onCancel when Cancel is clicked", async () => {
    render(
      <UnverifiedChangesModal
        documents={documents}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("calls onConfirm when Send Request is clicked", async () => {
    render(
      <UnverifiedChangesModal
        documents={documents}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Send Request" }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });
});
