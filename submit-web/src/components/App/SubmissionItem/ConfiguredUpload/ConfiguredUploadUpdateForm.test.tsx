import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ConfiguredUploadUpdateForm } from "./ConfiguredUploadUpdateForm";
import { UPLOAD_NOT_CONFIGURED_MESSAGE } from "./UploadNotConfigured";
import { SubmissionItem, SubmissionItemMethod } from "@/models/SubmissionItem";
import { UploadConfig } from "@/models/PackageTypeAdmin";

const mocks = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ projectId: "1", submissionPackageId: "2" }),
  useNavigate: () => mocks.navigate,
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
vi.mock("@/components/App/SubmissionItem/DocumentsTable", () => ({
  default: (props: {
    destination: { value: string };
    header?: string;
    acceptedFileTypes?: string[];
    maxFileSizeMb?: number;
  }) => (
    <div
      data-testid={`table-${props.destination.value}`}
      data-header={props.header}
      data-types={(props.acceptedFileTypes ?? []).join(",")}
      data-max-mb={props.maxFileSizeMb ?? ""}
    />
  ),
}));

const config: UploadConfig = {
  sections: [
    {
      role: "main",
      label: "Upload Engagement Plan",
      folder: "engagement_plans",
      accepted_file_types: ["pdf"],
      max_file_size_mb: 499,
    },
    {
      role: "supporting",
      label: "Upload Supporting Documents",
      table_header: "Supporting Documents",
      folder: "engagement_plan_supporting_documents",
    },
  ],
};

const makeItem = (uploadConfig: UploadConfig | null) =>
  ({
    id: 5,
    type: {
      id: 9,
      name: "Engagement Plan",
      submission_method: SubmissionItemMethod.DOCUMENT_UPLOAD,
      upload_config: uploadConfig,
    },
    submissions: [],
  }) as unknown as SubmissionItem;

describe("ConfiguredUploadUpdateForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the not-configured message without an upload config", () => {
    render(<ConfiguredUploadUpdateForm submissionItem={makeItem(null)} />);

    expect(screen.getByRole("alert")).toHaveTextContent(UPLOAD_NOT_CONFIGURED_MESSAGE);
  });

  it("renders a documents table per section with its heading and header", () => {
    render(<ConfiguredUploadUpdateForm submissionItem={makeItem(config)} />);

    expect(screen.getByText("Upload Engagement Plan")).toBeInTheDocument();
    expect(screen.getByText("Upload Supporting Documents")).toBeInTheDocument();
    expect(screen.getByTestId("table-engagement_plans")).toHaveAttribute(
      "data-header",
      "Upload Engagement Plan",
    );
    expect(
      screen.getByTestId("table-engagement_plan_supporting_documents"),
    ).toHaveAttribute("data-header", "Supporting Documents");
  });

  it("passes the section limits to the documents table", () => {
    render(<ConfiguredUploadUpdateForm submissionItem={makeItem(config)} />);

    const table = screen.getByTestId("table-engagement_plans");
    expect(table).toHaveAttribute("data-types", "pdf");
    expect(table).toHaveAttribute("data-max-mb", "499");
  });

  it("returns to the package page on Save & Exit", () => {
    render(<ConfiguredUploadUpdateForm submissionItem={makeItem(config)} />);

    fireEvent.click(screen.getByText("Save & Exit"));

    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/proponent/projects/1/submission-packages/2",
    });
  });

  it("shows the introduction, with its link, above the sections", () => {
    render(
      <ConfiguredUploadUpdateForm
        submissionItem={makeItem({
          ...config,
          intro: '<p>See the <a href="https://example.com/guide.pdf">guide</a>.</p>',
        })}
      />,
    );

    const link = screen.getByRole("link", { name: "guide" });
    expect(link).toHaveAttribute("target", "_blank");
    const intro = screen.getByTestId("upload-intro");
    const heading = screen.getByText("Upload Engagement Plan");
    expect(
      intro.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows no introduction when none is configured", () => {
    render(<ConfiguredUploadUpdateForm submissionItem={makeItem(config)} />);

    expect(screen.queryByTestId("upload-intro")).toBeNull();
  });
});