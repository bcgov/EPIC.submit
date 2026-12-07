import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DocumentsTable from "./index";
import { S3_FOLDER } from "@/models/documentUploadConfig";
import { Submission } from "@/models/Submission";
import { SUBMISSION_ITEM_TYPE } from "@/models/SubmissionItem";

const submitted = {
  id: 1,
  item_id: 10,
  type: "DOCUMENT",
  status: "SUBMITTED",
  minor_version: 1,
  version: 1,
  submitted_by: "Proponent",
  submitted_document: { name: "ipd.pdf", url: "s3/ipd.pdf", folder: "ipds" },
} as unknown as Submission;

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ submissionPackageId: "1", submissionId: "10", projectId: "3" }),
}));

const itemQuery = {
  data: {
    type: { name: SUBMISSION_ITEM_TYPE.IPD },
    submissions: [submitted],
  },
  isPending: false,
};

vi.mock("@/hooks/api/useItems", () => ({
  useGetSubmissionItem: () => itemQuery,
}));
vi.mock("@/hooks/api/useSubmissions", () => ({
  useDeleteSubmission: () => ({ mutateAsync: vi.fn() }),
  useReplaceSubmussion: () => ({ mutateAsync: vi.fn() }),
  createDocumentSubmission: vi.fn(),
}));
vi.mock("@/hooks/api/useObjectStorage", () => ({
  saveObject: vi.fn(),
  deleteDocument: vi.fn(),
}));
vi.mock("@/components/Shared/GeoApprovedBadge", () => ({
  GeoApprovedBadge: () => null,
}));
vi.mock("@/components/App/Submission/ItemsTable/DocumentsSubTable", () => ({
  default: () => null,
}));

describe("DocumentsTable file types", () => {
  it("restricts Replace to the section's file types", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DocumentsTable
          destination={S3_FOLDER.IPDS}
          setIsPendingUpload={vi.fn()}
        />
      </QueryClientProvider>,
    );

    const row = screen.getByText("Replace").closest("tr") as HTMLElement;
    expect(row.querySelector('input[type="file"]')).toHaveAttribute(
      "accept",
      ".pdf",
    );
  });
});
