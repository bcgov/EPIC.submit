/**
 * @vitest-environment jsdom
 *
 * DOMPurify needs a spec-compliant DOM; happy-dom leaves disallowed children such as <script>
 * in place (capricorn86/happy-dom#1810). See sanitizeBannerHtml.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfiguredUploadProponentView } from "./ConfiguredUploadProponentView";
import { UPLOAD_NOT_CONFIGURED_MESSAGE } from "./UploadNotConfigured";
import { QUERY_KEY } from "@/hooks/api/constants";
import { SubmissionItem, SubmissionItemMethod } from "@/models/SubmissionItem";
import { UploadConfig } from "@/models/PackageTypeAdmin";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  saveSubmission: vi.fn(),
  refetch: vi.fn(),
  notifySuccess: vi.fn(),
  notifyError: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({
    projectId: "1",
    submissionPackageId: "2",
    submissionId: "5",
  }),
  useNavigate: () => mocks.navigate,
  Navigate: () => <div>navigate-to-error</div>,
}));
vi.mock("@/hooks/api/useProjects", () => ({
  useGetAccountProject: () => ({ data: { project: { name: "Project" } } }),
}));
vi.mock("@/hooks/api/usePackages", () => ({
  useGetSubmissionPackage: () => ({ refetch: mocks.refetch }),
}));
vi.mock("@/hooks/api/useSubmissions", () => ({
  useSaveSubmission: () => ({ mutateAsync: mocks.saveSubmission }),
}));
vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { success: mocks.notifySuccess, error: mocks.notifyError },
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
  default: ({ onSubmit }: { onSubmit: () => void }) => (
    <button onClick={onSubmit}>Save & Exit</button>
  ),
}));
vi.mock("@/components/App/DocumentUpload/GenericDocumentUploadSection", () => ({
  GenericDocumentUploadSection: ({
    sections,
    title,
  }: {
    sections: { name: string; heading?: string }[];
    title?: string;
  }) => (
    <div>
      <h2>{title}</h2>
      {sections.map((section) => (
        <p key={section.name}>{section.heading}</p>
      ))}
    </div>
  ),
}));

const config: UploadConfig = {
  kind: "document_upload",
  title: "Engagement Plan Upload",
  intro: "Read this first.",
  sections: [
    { role: "main", label: "Upload Engagement Plan", folder: "engagement_plans" },
    {
      role: "supporting",
      label: "Upload Supporting Documents",
      folder: "engagement_plan_supporting_documents",
    },
  ],
};

const makeItem = (
  uploadConfig: UploadConfig | null,
  folders: string[] = [],
  status = "NEW",
) =>
  ({
    id: 5,
    status,
    type: {
      id: 9,
      name: "Engagement Plan",
      submission_method: SubmissionItemMethod.DOCUMENT_UPLOAD,
      upload_config: uploadConfig,
    },
    submissions: folders.map((folder, index) => ({
      id: index + 1,
      type: "DOCUMENT",
      submitted_document: { folder, url: `s3://${folder}/file.pdf` },
    })),
  }) as unknown as SubmissionItem;

const renderView = (item: SubmissionItem) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData([QUERY_KEY.SUBMISSION_ITEM, 5], item);
  return render(
    <QueryClientProvider client={queryClient}>
      <ConfiguredUploadProponentView submissionItem={item} />
    </QueryClientProvider>,
  );
};

describe("ConfiguredUploadProponentView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.saveSubmission.mockResolvedValue({});
    mocks.refetch.mockResolvedValue({});
  });

  it("shows the not-configured message when the item type has no upload config", () => {
    renderView(makeItem(null));

    expect(screen.getByRole("alert")).toHaveTextContent(UPLOAD_NOT_CONFIGURED_MESSAGE);
  });

  it("shows the not-configured message when the config has no sections", () => {
    renderView(makeItem({ sections: [] }));

    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("renders the configured title, intro and section headings", () => {
    renderView(makeItem(config));

    expect(screen.getByText("Engagement Plan Upload")).toBeInTheDocument();
    expect(screen.getByText("Read this first.")).toBeInTheDocument();
    expect(screen.getByText("Upload Engagement Plan")).toBeInTheDocument();
    expect(screen.getByText("Upload Supporting Documents")).toBeInTheDocument();
  });

  it("shows a rich text introduction with its link, sanitized and opening in a new tab", () => {
    renderView(
      makeItem({
        ...config,
        intro:
          '<p>Read the <a href="https://example.com/guide.pdf">guide</a>.<script>alert(1)</script></p>',
      }),
    );

    const link = screen.getByRole("link", { name: "guide" });
    expect(link).toHaveAttribute("href", "https://example.com/guide.pdf");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByTestId("upload-intro").innerHTML).not.toContain("script");
  });

  it("places the introduction above the section title", () => {
    renderView(makeItem(config));

    const intro = screen.getByText("Read this first.");
    const title = screen.getByText("Engagement Plan Upload");
    expect(
      intro.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows no introduction when the config has none or only an empty paragraph", () => {
    renderView(makeItem({ ...config, intro: "<p><br></p>" }));

    expect(screen.queryByTestId("upload-intro")).toBeNull();
  });
  it("falls back to the default title when none is configured", () => {
    renderView(makeItem({ sections: config.sections }));

    expect(screen.getByText("Document(s) Upload")).toBeInTheDocument();
  });

  it("saves the item as completed when a main section has a file", async () => {
    renderView(makeItem(config, ["engagement_plans"]));

    fireEvent.click(screen.getByText("Save & Exit"));

    await waitFor(() => expect(mocks.saveSubmission).toHaveBeenCalledTimes(1));
    expect(mocks.saveSubmission.mock.calls[0][0].data).toMatchObject({
      type: "FORM",
      status: "COMPLETED",
      item_id: "5",
    });
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: "/proponent/projects/1/submission-packages/2",
      }),
    );
    expect(mocks.notifySuccess).toHaveBeenCalledWith("Submission saved successfully");
  });

  it("keeps the status when only a supporting file is uploaded", async () => {
    renderView(makeItem(config, ["engagement_plan_supporting_documents"], "NEW"));

    fireEvent.click(screen.getByText("Save & Exit"));

    await waitFor(() => expect(mocks.saveSubmission).toHaveBeenCalledTimes(1));
    expect(mocks.saveSubmission.mock.calls[0][0].data.status).toBe("NEW");
  });

  it("drops a completed item to partially completed when the main file is gone", async () => {
    renderView(makeItem(config, [], "COMPLETED"));

    fireEvent.click(screen.getByText("Save & Exit"));

    await waitFor(() => expect(mocks.saveSubmission).toHaveBeenCalledTimes(1));
    expect(mocks.saveSubmission.mock.calls[0][0].data.status).toBe("PARTIALLY_COMPLETED");
  });

  it("shows the API message and stays on the page when saving fails", async () => {
    mocks.saveSubmission.mockRejectedValue(
      Object.assign(new Error("bad"), {
        isAxiosError: true,
        response: { data: { message: "Upload at least one file." } },
      }),
    );
    renderView(makeItem(config, ["engagement_plans"]));

    fireEvent.click(screen.getByText("Save & Exit"));

    await waitFor(() =>
      expect(mocks.notifyError).toHaveBeenCalledWith("Upload at least one file."),
    );
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("shows a generic error when saving fails without an API message", async () => {
    mocks.saveSubmission.mockRejectedValue(new Error("network"));
    renderView(makeItem(config, ["engagement_plans"]));

    fireEvent.click(screen.getByText("Save & Exit"));

    await waitFor(() =>
      expect(mocks.notifyError).toHaveBeenCalledWith("Failed to save submission"),
    );
  });
});
