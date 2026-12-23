import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ItemsTable from ".";
import { SubmissionPackage } from "@/models/Package";
import { SUBMISSION_TYPE } from "@/models/Submission";

const mockTableStore = vi.fn();

vi.mock("@/store/accountStore", () => ({
  useAccount: () => ({ userType: "PROPONENT" }),
}));

vi.mock("@/store/fileStore", () => ({
  useFileStore: () => ({ initializeFiles: vi.fn() }),
}));

vi.mock("@/components/App/Submission/packageTableStore", () => ({
  usePackageTableStore: () => mockTableStore(),
}));

vi.mock("@/components/App/Submission/ItemsTable/ItemsTableHead", () => ({
  default: () => <thead />,
}));

vi.mock("@/components/App/SubmissionItem/InternalDocuments/Rows", () => ({
  default: () => null,
}));

vi.mock("@/components/App/Submission/SubmissionItemTableRow", () => ({
  default: ({ error }: { error: boolean }) => (
    <tr>
      <td data-testid="row-error">{String(error)}</td>
    </tr>
  ),
}));

const buildPackage = (
  typeName: string,
  approvalType: string,
  documentCount: number,
) =>
  ({
    id: 1,
    type: { name: typeName, approval_type: approvalType },
    internal_staff_documents: [],
    update_requests: [],
    items: [
      {
        id: 1,
        type_id: 1,
        status: "NOT_STARTED",
        type: { id: 1, name: "Upload Files/Documents", submission_method: "DOCUMENT_UPLOAD" },
        is_required: true,
        submissions: Array.from({ length: documentCount }, () => ({
          type: SUBMISSION_TYPE.DOCUMENT,
        })),
      },
    ],
  }) as unknown as SubmissionPackage;

const renderTable = (submissionPackage: SubmissionPackage) =>
  render(
    <ItemsTable
      submissionPackage={submissionPackage}
      accountProject={{ account_project_works: [] } as never}
    />,
  );

describe("ItemsTable", () => {
  beforeEach(() => {
    mockTableStore.mockReturnValue({ isValidating: true });
  });

  it("flags a named submission type with no documents once validating", () => {
    renderTable(buildPackage("Documents related to Process Planning", "A", 0));
    expect(screen.getByTestId("row-error")).toHaveTextContent("true");
  });

  it("does not flag a named submission type that has a document", () => {
    renderTable(buildPackage("Documents related to Process Planning", "A", 1));
    expect(screen.getByTestId("row-error")).toHaveTextContent("false");
  });

  it("still flags Additional Information with no documents", () => {
    renderTable(buildPackage("Additional Information", "A", 0));
    expect(screen.getByTestId("row-error")).toHaveTextContent("true");
  });

  it("validates the item itself for other approval types", () => {
    renderTable(buildPackage("Other", "B", 1));
    expect(screen.getByTestId("row-error")).toHaveTextContent("true");
  });
});
