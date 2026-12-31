import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DocumentsTable from ".";
import { S3_FOLDER } from "@/models/documentUploadConfig";

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ submissionId: "1", projectId: "1" }),
}));
// Stable reference: the component syncs state on every new submissionItem.
const { submissionItem } = vi.hoisted(() => ({
  submissionItem: {
    type: { name: "Initial Project Description" },
    submissions: [],
  },
}));
vi.mock("@/hooks/api/useItems", () => ({
  useGetSubmissionItem: () => ({ data: submissionItem, isPending: false }),
}));
vi.mock("./AddDocumentActionButton", () => ({
  AddDocumentActionButton: () => null,
}));

const renderTable = (header?: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DocumentsTable
        destination={S3_FOLDER.IPD_SUPPORTING_DOCUMENTS}
        setIsPendingUpload={vi.fn()}
        header={header}
      />
    </QueryClientProvider>,
  );

describe("DocumentsTable", () => {
  it("shows the header prop in the primary row", () => {
    renderTable("Supporting Documents");

    expect(screen.getByText("Supporting Documents")).toBeInTheDocument();
    expect(
      screen.queryByText("Initial Project Description"),
    ).not.toBeInTheDocument();
  });

  it("falls back to the item type label", () => {
    renderTable();

    expect(
      screen.getByText("Initial Project Description"),
    ).toBeInTheDocument();
  });
});
