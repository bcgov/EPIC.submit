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
  () => ({
    ControlledFileUpload: ({
      name,
      maxSize,
      accept,
      multiple,
    }: {
      name: string;
      maxSize?: number;
      multiple?: boolean;
      accept?: Record<string, string[]>;
    }) => (
      <div
        data-testid={`upload-${name}`}
        data-max-size={maxSize ?? ""}
        data-multiple={String(multiple)}
        data-accept={Object.values(accept ?? {}).flat().sort().join(",")}
      />
    ),
  }),
);
vi.mock("@/components/App/DocumentUpload/DocumentTable", () => ({
  default: ({
    header,
    isGeoSpatial,
  }: {
    header: string;
    isGeoSpatial?: boolean;
  }) => (
    <div data-testid="table-header" data-geo={String(Boolean(isGeoSpatial))}>
      {header}
    </div>
  ),
}));

const renderSections = (sections: UploadSectionConfig[]) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(getAccountProjectQueryOptions(1).queryKey, {
    project: { name: "Test Project" },
  } as never);
  return render(
    <QueryClientProvider client={queryClient}>
      <GenericDocumentUploadSection sections={sections} />
    </QueryClientProvider>,
  );
};

const renderSection = (section: UploadSectionConfig) => renderSections([section]);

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

  it("shows a heading verbatim without adding the Upload prefix", () => {
    renderSection({
      name: "engagement_plans",
      label: "Upload Engagement Plan",
      heading: "Upload Engagement Plan",
      destination: S3_FOLDER.ENGAGEMENT_PLANS,
    });

    expect(
      screen.getByText("Upload Engagement Plan", { selector: "p" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Upload Upload Engagement Plan")).toBeNull();
  });

  it("leaves Upload out of the table header derived from the label", () => {
    renderSection({
      name: "engagement_plans",
      label: "Upload Engagement Plan",
      heading: "Upload Engagement Plan",
      destination: S3_FOLDER.ENGAGEMENT_PLANS,
    });

    expect(screen.getByTestId("table-header")).toHaveTextContent(/^Engagement Plan$/);
  });

  it("keeps the built-in helper text for legacy sections", () => {
    renderSection({
      name: "legacy",
      label: "Legacy",
      destination: S3_FOLDER.UPLOAD_DOCUMENTS,
    });

    expect(
      screen.getByText(
        "Must be unlocked PDF document (i.e., not password protected).",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Any proposed changes must be in tracked changes."),
    ).toBeInTheDocument();
  });

  it("hides the built-in helper text when the section turns it off", () => {
    renderSection({
      name: "configured",
      label: "Configured",
      destination: S3_FOLDER.UPLOAD_DOCUMENTS,
      showDefaultHelperText: false,
    });

    expect(screen.queryByText(/Must be unlocked PDF/)).toBeNull();
    expect(screen.queryByText(/tracked changes/)).toBeNull();
  });

  it("renders a multi-line description with line breaks preserved", () => {
    renderSection({
      name: "configured",
      label: "Configured",
      destination: S3_FOLDER.UPLOAD_DOCUMENTS,
      description: "First line.\nSecond line.",
    });

    const description = screen.getByText(/First line\./);
    expect(description.textContent).toBe("First line.\nSecond line.");
    expect(description).toHaveStyle({ whiteSpace: "pre-line" });
  });

  it("enforces and shows the configured max file size", () => {
    renderSection({
      name: "configured",
      label: "Configured",
      destination: S3_FOLDER.UPLOAD_DOCUMENTS,
      maxFileSizeMb: 499,
    });

    expect(screen.getByTestId("upload-configured")).toHaveAttribute(
      "data-max-size",
      String(499 * 1024 * 1024),
    );
    expect(screen.getByText(/Max file\s+size: 499 MB\./)).toBeInTheDocument();
  });

  it("does not enforce a size for a plain section and shows the default", () => {
    renderSection({
      name: "plain",
      label: "Plain",
      destination: S3_FOLDER.UPLOAD_DOCUMENTS,
    });

    expect(screen.getByTestId("upload-plain")).toHaveAttribute("data-max-size", "");
    expect(screen.getByText(/Max file\s+size: 500 MB\./)).toBeInTheDocument();
  });

  it("keeps the geospatial limit for a section named geospatial", () => {
    renderSection({
      name: "geospatial",
      label: "Geospatial Files",
      destination: S3_FOLDER.GEOSPATIAL,
      acceptedFileTypes: ["shp", "zip"],
    });

    expect(screen.getByTestId("upload-geospatial")).toHaveAttribute(
      "data-max-size",
      String(20 * 1024 * 1024),
    );
    expect(screen.getByTestId("table-header")).toHaveAttribute("data-geo", "true");
  });

  it("allows only a single file for a geospatial section", () => {
    renderSection({
      name: "geospatial",
      label: "Geospatial Files",
      destination: S3_FOLDER.GEOSPATIAL,
    });
    expect(screen.getByTestId("upload-geospatial")).toHaveAttribute(
      "data-multiple",
      "false",
    );
  });

  it("allows multiple files for a non-geospatial section", () => {
    renderSection({
      name: "plain",
      label: "Plain",
      destination: S3_FOLDER.UPLOAD_DOCUMENTS,
    });
    expect(screen.getByTestId("upload-plain")).toHaveAttribute(
      "data-multiple",
      "true",
    );
  });

  it("uses the accepted file types of each section, not a merged list", () => {
    renderSections([
      {
        name: "first",
        label: "First",
        destination: S3_FOLDER.IPDS,
        acceptedFileTypes: ["pdf"],
      },
      {
        name: "second",
        label: "Second",
        destination: S3_FOLDER.IPD_SUPPORTING_DOCUMENTS,
        acceptedFileTypes: ["xlsx"],
      },
    ]);

    expect(screen.getByTestId("upload-first")).toHaveAttribute("data-accept", ".pdf");
    expect(screen.getByTestId("upload-second")).toHaveAttribute("data-accept", ".xlsx");
    expect(screen.getByText("Accepted file types: pdf. Max file size: 500 MB.")).toBeInTheDocument();
    expect(screen.getByText("Accepted file types: xlsx. Max file size: 500 MB.")).toBeInTheDocument();
  });
});
