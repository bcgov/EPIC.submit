import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  GenericDocumentUploadSection,
  UploadSectionConfig,
} from "./GenericDocumentUploadSection";
import { S3_FOLDER } from "@/models/documentUploadConfig";
import { getAccountProjectQueryOptions } from "@/hooks/api/useProjects";

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ submissionId: "1", projectId: "1" }),
  Navigate: () => null,
}));
vi.mock("@/store/fileStore", () => ({
  useFileStore: () => ({
    reset: vi.fn(),
    files: [],
    addPendingFile: vi.fn(),
    pendingFiles: [],
    initializeFiles: vi.fn(),
  }),
}));
vi.mock(
  "@/components/Shared/ControlledFormFields/ControlledFileUpload",
  () => ({ ControlledFileUpload: () => null }),
);
vi.mock("@/components/App/DocumentUpload/DocumentTable", () => ({
  default: ({ header }: { header: string }) => (
    <div data-testid="table-header">{header}</div>
  ),
}));

const renderSection = (section: UploadSectionConfig) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(getAccountProjectQueryOptions(1).queryKey, {
    project: { name: "Test Project" },
  } as never);
  return render(
    <QueryClientProvider client={queryClient}>
      <GenericDocumentUploadSection sections={[section]} />
    </QueryClientProvider>,
  );
};

describe("GenericDocumentUploadSection", () => {
  it("uses tableHeader for the table and label for the section header", () => {
    renderSection({
      name: "uploadDocuments",
      label: "your Early Engagement Checklist",
      tableHeader: "Early Engagement Checklist",
      destination: S3_FOLDER.UPLOAD_DOCUMENTS,
    });

    expect(
      screen.getByText("Upload your Early Engagement Checklist"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("table-header")).toHaveTextContent(
      /^Early Engagement Checklist$/,
    );
  });

  it("falls back to label when tableHeader is not set", () => {
    renderSection({
      name: "uploadDocuments",
      label: "your documents",
      destination: S3_FOLDER.UPLOAD_DOCUMENTS,
    });

    expect(screen.getByTestId("table-header")).toHaveTextContent(
      /^your documents$/,
    );
  });
});
