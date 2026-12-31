import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ConfiguredUploadStaffView } from "./ConfiguredUploadStaffView";
import { UPLOAD_NOT_CONFIGURED_MESSAGE } from "./UploadNotConfigured";
import { SubmissionItem, SubmissionItemMethod } from "@/models/SubmissionItem";
import { UploadConfig } from "@/models/PackageTypeAdmin";

const mocks = vi.hoisted(() => ({
  handleFlagSection: vi.fn(),
  pendingRequests: [] as unknown[],
  submissionPackage: { id: 2 } as unknown,
  accountProject: { project: { name: "Project" } } as unknown,
}));

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ projectId: "1", submissionPackageId: "2" }),
  Navigate: () => <div>navigate-to-error</div>,
}));
vi.mock("@/hooks/api/useProjects", () => ({
  useGetAccountProjectForStaff: () => ({ data: mocks.accountProject }),
}));
vi.mock("./useSectionUpdateRequests", () => ({
  useSectionUpdateRequests: () => ({
    submissionPackage: mocks.submissionPackage,
    pendingRequests: mocks.pendingRequests,
    sentRequests: [],
    isCreatingRequest: false,
    handleFlagSection: mocks.handleFlagSection,
    handleRemoveFlag: vi.fn(),
    handleUpdateNote: vi.fn(),
    handleSendRequests: vi.fn(),
  }),
}));
vi.mock("@/components/App/SubmissionItem/SubmissionFormContainer", () => ({
  SubmissionFormContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/App/SubmissionItem/SectionUpdateRequestPanel", () => ({
  SectionUpdateRequestPanel: () => <div>update-request-panel</div>,
}));
vi.mock("@/components/App/Submission/ItemsTable/ItemsTableHead", () => ({
  default: () => null,
}));
vi.mock("@/components/App/Submission/ItemsTable/DocumentSubRow", () => ({
  default: ({
    documentSubmission,
  }: {
    documentSubmission: { submitted_document: { name: string } };
  }) => (
    <tr>
      <td>{documentSubmission.submitted_document.name}</td>
    </tr>
  ),
}));

const config: UploadConfig = {
  title: "Plan Documents",
  sections: [
    { role: "main", label: "Upload Engagement Plan", folder: "engagement_plans" },
    {
      role: "supporting",
      label: "Upload Supporting Documents",
      folder: "supporting",
    },
  ],
};

const makeItem = (uploadConfig: UploadConfig | null): SubmissionItem =>
  ({
    id: 5,
    type_id: 9,
    type: {
      id: 9,
      name: "Engagement Plan",
      submission_method: SubmissionItemMethod.DOCUMENT_UPLOAD,
      upload_config: uploadConfig,
    },
    submissions: [
      {
        id: 1,
        type: "DOCUMENT",
        submitted_document: { folder: "engagement_plans", name: "plan.pdf" },
      },
      {
        id: 2,
        type: "DOCUMENT",
        submitted_document: { folder: "supporting", name: "notes.pdf" },
      },
      { id: 3, type: "FORM", submitted_document: null },
    ],
  }) as unknown as SubmissionItem;

describe("ConfiguredUploadStaffView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pendingRequests = [];
    mocks.submissionPackage = { id: 2 };
    mocks.accountProject = { project: { name: "Project" } };
  });

  it("shows the not-configured message without an upload config", () => {
    render(<ConfiguredUploadStaffView submissionItem={makeItem(null)} />);

    expect(screen.getByRole("alert")).toHaveTextContent(UPLOAD_NOT_CONFIGURED_MESSAGE);
  });

  it("lists each section's documents with its configured heading and title", () => {
    render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

    expect(screen.getByText("Plan Documents")).toBeInTheDocument();
    expect(screen.getByText("Upload Engagement Plan")).toBeInTheDocument();
    expect(screen.getByText("plan.pdf")).toBeInTheDocument();
    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
  });

  it("does not offer any upload control", () => {
    render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

    expect(screen.queryByText(/Drag and Drop/)).toBeNull();
    expect(screen.queryByText(/Add a New Document/)).toBeNull();
  });

  it("flags the item type when Request Update is clicked", () => {
    render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

    fireEvent.click(screen.getAllByText("Request Update")[0]);

    expect(mocks.handleFlagSection).toHaveBeenCalledWith(9, "Engagement Plan");
  });

  it.each(["A", "B"])(
    "hides Request Update once a type %s package is acknowledged",
    (approvalType) => {
      mocks.submissionPackage = {
        id: 2,
        status: ["ACKNOWLEDGED"],
        type: { approval_type: approvalType },
      };
      render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

      expect(screen.queryByText("Request Update")).toBeNull();
      expect(screen.getByText("plan.pdf")).toBeInTheDocument();
    },
  );

  it.each(["A", "B", "C"])(
    "hides Request Update on a withdrawn type %s package",
    (approvalType) => {
      mocks.submissionPackage = {
        id: 2,
        status: ["WITHDRAWN"],
        type: { approval_type: approvalType },
      };
      render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

      expect(screen.queryByText("Request Update")).toBeNull();
      expect(screen.getByText("plan.pdf")).toBeInTheDocument();
    },
  );

  it("keeps Request Update on an acknowledged type C package", () => {
    mocks.submissionPackage = {
      id: 2,
      status: ["ACKNOWLEDGED", "READY_FOR_APPROVAL"],
      type: { approval_type: "C" },
    };
    render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

    expect(screen.getAllByText("Request Update").length).toBeGreaterThan(0);
  });

  it("keeps Request Update on a type B package before acknowledgement", () => {
    mocks.submissionPackage = {
      id: 2,
      status: ["READY_FOR_ACKNOWLEDGEMENT"],
      type: { approval_type: "B" },
    };
    render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

    expect(screen.getAllByText("Request Update").length).toBeGreaterThan(0);
  });

  it("shows the update request panel once a section is flagged", () => {
    mocks.pendingRequests = [{ itemTypeId: 9, itemTypeName: "Engagement Plan", reason: "" }];
    render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

    expect(screen.getByText("update-request-panel")).toBeInTheDocument();
  });

  it("redirects to the error page when the package is not loaded", () => {
    mocks.submissionPackage = undefined;
    render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

    expect(screen.getByText("navigate-to-error")).toBeInTheDocument();
  });

  it("shows the introduction above the section title", () => {
    render(
      <ConfiguredUploadStaffView
        submissionItem={makeItem({
          ...config,
          intro: '<p>See the <a href="https://example.com/guide.pdf">guide</a>.</p>',
        })}
      />,
    );

    expect(screen.getByRole("link", { name: "guide" })).toBeInTheDocument();
    const intro = screen.getByTestId("upload-intro");
    const title = screen.getByText("Plan Documents");
    expect(
      intro.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows no introduction when none is configured", () => {
    render(<ConfiguredUploadStaffView submissionItem={makeItem(config)} />);

    expect(screen.queryByTestId("upload-intro")).toBeNull();
  });
});