import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { GeoSpatialUpdateForm } from "./index";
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
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    getQueryData: () => mocks.item,
    invalidateQueries: vi.fn(),
  }),
}));
vi.mock("@/hooks/api/useGeo", () => ({
  useGetGeoUploads: () => ({ data: [] }),
  useApproveGeoUpload: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/api/useSubmissions", () => ({
  useDeleteSubmission: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/api/useObjectStorage", () => ({ deleteDocument: vi.fn() }));
vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/components/App/SubmissionItem/SubmissionFormContainer", () => ({
  SubmissionFormContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/Shared/UnfinishedUploadsCheck", () => ({
  UnfinishedUploadsCheck: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/App/Map/MapPreviewModal", () => ({
  MapPreviewModal: () => null,
}));
vi.mock("@/components/App/SubmissionItem/DocumentsTable", () => ({
  default: (props: {
    header?: string;
    isGeoSpatial?: boolean;
    destination: { value: string };
  }) => (
    <div
      data-testid="documents-table"
      data-header={props.header ?? ""}
      data-geo={String(props.isGeoSpatial)}
      data-folder={props.destination.value}
    />
  ),
}));

const makeItem = (uploadConfig: UploadConfig | null) => ({
  id: 5,
  type: { id: 3, name: "Geospatial Information", upload_config: uploadConfig },
  submissions: [],
});

describe("GeoSpatialUpdateForm", () => {
  beforeEach(() => {
    mocks.item = makeItem(null);
  });

  it("shows the built-in heading and keeps GIS handling without a config", () => {
    render(<GeoSpatialUpdateForm />);

    expect(screen.getByText("Geospatial File(s)")).toBeInTheDocument();
    const table = screen.getByTestId("documents-table");
    expect(table).toHaveAttribute("data-header", "");
    expect(table).toHaveAttribute("data-geo", "true");
    expect(table).toHaveAttribute("data-folder", "geospatial");
  });

  it("shows the configured heading and table header", () => {
    mocks.item = makeItem({
      sections: [
        {
          role: "main",
          label: "Spatial Files",
          folder: "geospatial",
          table_header: "Uploaded Spatial Files",
        },
      ],
    });
    render(<GeoSpatialUpdateForm />);

    expect(screen.getByText("Spatial Files")).toBeInTheDocument();
    expect(screen.getByTestId("documents-table")).toHaveAttribute(
      "data-header",
      "Uploaded Spatial Files",
    );
  });

  it("keeps the geospatial folder and processing whatever the config says", () => {
    mocks.item = makeItem({
      sections: [{ role: "main", label: "Maps", folder: "maps" }],
    });
    render(<GeoSpatialUpdateForm />);

    const table = screen.getByTestId("documents-table");
    expect(table).toHaveAttribute("data-folder", "geospatial");
    expect(table).toHaveAttribute("data-geo", "true");
  });

  it("shows no text above the title when no introduction is saved", () => {
    render(<GeoSpatialUpdateForm />);

    expect(screen.queryByTestId("upload-intro")).toBeNull();
    expect(screen.queryByText(/Spatial Data Submission Guideline/)).toBeNull();
  });

  it("shows the configured introduction, with its link, above the title", () => {
    mocks.item = makeItem({
      intro: '<p>Review the <a href="https://example.com/gis.pdf">Spatial Data Guideline</a>.</p>',
      sections: [{ role: "main", label: "Geospatial Files", folder: "geospatial" }],
    });
    render(<GeoSpatialUpdateForm />);

    const link = screen.getByRole("link", { name: "Spatial Data Guideline" });
    expect(link).toHaveAttribute("href", "https://example.com/gis.pdf");
    expect(link).toHaveAttribute("target", "_blank");
  });
});