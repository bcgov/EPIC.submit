import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AddDocumentActionButton } from "./AddDocumentActionButton";
import { S3_FOLDER, UploadDestination } from "@/models/documentUploadConfig";

const saveObject = vi.fn();
const createDocumentSubmission = vi.fn();
const notifyError = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ submissionPackageId: "1", submissionId: "7" }),
}));
vi.mock("@/hooks/api/useObjectStorage", () => ({
  saveObject: (...args: unknown[]) => saveObject(...args),
}));
vi.mock("@/hooks/api/useSubmissions", () => ({
  createDocumentSubmission: (...args: unknown[]) =>
    createDocumentSubmission(...args),
}));
vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: (...args: unknown[]) => notifyError(...args) },
}));

function renderButton(destination: UploadDestination) {
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <AddDocumentActionButton
        destination={destination}
        folderPath="submissions/project/folder/"
        handleAddDocument={vi.fn()}
        setIsPendingUpload={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return container.querySelector('input[type="file"]') as HTMLInputElement;
}

const pick = (input: HTMLInputElement, name: string) =>
  fireEvent.change(input, { target: { files: [new File(["x"], name)] } });

describe("AddDocumentActionButton file types", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveObject.mockResolvedValue("s3/url");
    createDocumentSubmission.mockResolvedValue({ id: 1 });
  });

  it("offers only PDF files for a PDF only section", () => {
    expect(renderButton(S3_FOLDER.IPDS)).toHaveAttribute("accept", ".pdf");
  });

  it("refuses a file type the section does not accept", async () => {
    pick(renderButton(S3_FOLDER.ENGAGEMENT_PLANS), "plan.docx");

    await waitFor(() =>
      expect(notifyError).toHaveBeenCalledWith(
        "Invalid file type. Accepted file types: pdf.",
      ),
    );
    expect(saveObject).not.toHaveBeenCalled();
  });

  it("uploads a file type the section accepts", async () => {
    pick(renderButton(S3_FOLDER.IPD_SUPPORTING_DOCUMENTS), "table.xlsx");

    await waitFor(() => expect(saveObject).toHaveBeenCalled());
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("leaves Management Plan sections unchanged", () => {
    expect(renderButton(S3_FOLDER.MANAGEMENT_PLANS)).not.toHaveAttribute(
      "accept",
    );
  });
});
