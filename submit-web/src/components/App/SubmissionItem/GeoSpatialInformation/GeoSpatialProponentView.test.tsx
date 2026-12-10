import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { GeoSpatialProponentView } from "./GeoSpatialProponentView";
import { UploadConfig } from "@/models/PackageTypeAdmin";

const mocks = vi.hoisted(() => ({
  item: undefined as unknown,
}));

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({
    projectId: "1",
    submissionPackageId: "2",
    submissionId: "5",
  }),
  useNavigate: () => vi.fn(),
  Navigate: () => <div>navigate-to-error</div>,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    getQueryData: () => mocks.item,
    invalidateQueries: vi.fn(),
  }),
}));
vi.mock("@/hooks/api/useProjects", () => ({
  useGetAccountProject: () => ({ data: { project: { name: "Project" } } }),
}));
vi.mock("@/hooks/api/usePackages", () => ({
  useGetSubmissionPackage: () => ({ refetch: vi.fn() }),
}));
vi.mock("@/hooks/api/useSubmissions", () => ({
  useSaveSubmission: () => ({ mutateAsync: vi.fn() }),
  useDeleteSubmission: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/api/useGeo", () => ({
  useGetGeoUploads: () => ({ data: [] }),
  useApproveGeoUpload: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/api/useObjectStorage", () => ({ deleteDocument: vi.fn() }));
vi.mock("@/store/fileStore", () => ({
  useFileStore: () => ({ removeFile: vi.fn() }),
}));
vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/components/App/SubmissionItem/SubmissionFormContainer", () => ({
  SubmissionFormContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/Shared/Overlays/SubmitLoaderBackdrop", () => ({
  SubmitLoaderBackdrop: () => null,
}));
vi.mock("@/components/Shared/Forms/common", () => ({
  default: ({ children }: { children: React.ReactNode }) => <form>{children}</form>,
}));
vi.mock("@/components/App/SubmissionItem/SubmissionActionButtons", () => ({
  default: () => <button>Save & Exit</button>,
}));
vi.mock("@/components/App/Map/MapPreviewModal", () => ({
  MapPreviewModal: () => null,
}));
vi.mock("@/components/App/DocumentUpload/GenericDocumentUploadSection", () => ({
  GenericDocumentUploadSection: ({
    sections,
    title,
  }: {
    sections: Record<string, unknown>[];
    title?: string;
  }) => (
    <div>
      <h2>{title}</h2>
      <pre data-testid="sections">{JSON.stringify(sections)}</pre>
    </div>
  ),
}));

const makeItem = (uploadConfig: UploadConfig | null) => ({
  id: 5,
  status: "NEW",
  type: { id: 3, name: "Geospatial Information", upload_config: uploadConfig },
  submissions: [],
});

const renderedSection = () =>
  JSON.parse(screen.getByTestId("sections").textContent ?? "[]")[0];

describe("GeoSpatialProponentView", () => {
  beforeEach(() => {
    mocks.item = makeItem(null);
  });

  it("keeps the built-in text without an upload config", () => {
    render(<GeoSpatialProponentView />);

    expect(screen.getByText("Geospatial File(s) Upload")).toBeInTheDocument();
    expect(renderedSection()).toMatchObject({
      name: "geospatial",
      label: "Geospatial Files",
      acceptedFileTypes: ["shp", "zip"],
      acceptedFileTypesCriteria: "Must contain shape files",
    });
    expect(renderedSection().heading).toBeUndefined();
  });

  it("shows the configured title, label, table header and description", () => {
    mocks.item = makeItem({
      title: "Spatial Data",
      sections: [
        {
          role: "main",
          label: "Upload Spatial Files",
          folder: "geospatial",
          table_header: "Spatial Files",
          description: "Zip the shapefile.\nInclude every part.",
        },
      ],
    });
    render(<GeoSpatialProponentView />);

    expect(screen.getByText("Spatial Data")).toBeInTheDocument();
    expect(renderedSection()).toMatchObject({
      heading: "Upload Spatial Files",
      tableHeader: "Spatial Files",
      description: "Zip the shapefile.\nInclude every part.",
    });
  });

  it("keeps the folder and file types fixed whatever the config says", () => {
    mocks.item = makeItem({
      sections: [
        {
          role: "main",
          label: "Maps",
          folder: "maps",
          accepted_file_types: ["pdf"],
          max_file_size_mb: 400,
        },
      ],
    });
    render(<GeoSpatialProponentView />);

    const section = renderedSection();
    expect(section.name).toBe("geospatial");
    expect(section.destination.value).toBe("geospatial");
    expect(section.acceptedFileTypes).toEqual(["shp", "zip"]);
    expect(section.maxFileSizeMb).toBeUndefined();
  });

  it("shows no text above the title when no introduction is saved", () => {
    render(<GeoSpatialProponentView />);

    expect(screen.queryByTestId("upload-intro")).toBeNull();
    expect(screen.queryByText(/Spatial Data Submission Guideline/)).toBeNull();
  });

  it("shows the configured introduction, with its link, above the title", () => {
    mocks.item = makeItem({
      intro: '<p>Review the <a href="https://example.com/gis.pdf">Spatial Data Guideline</a>.</p>',
      sections: [{ role: "main", label: "Geospatial Files", folder: "geospatial" }],
    });
    render(<GeoSpatialProponentView />);

    const link = screen.getByRole("link", { name: "Spatial Data Guideline" });
    expect(link).toHaveAttribute("href", "https://example.com/gis.pdf");
    expect(link).toHaveAttribute("target", "_blank");
  });
});