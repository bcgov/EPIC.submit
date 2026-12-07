import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Table, TableBody } from "@mui/material";
import Row from "./Row";
import { Submission } from "@/models/Submission";
import {
  DEFAULT_ACCEPTED_FILE_TYPES,
  PDF_ONLY_FILE_TYPES,
} from "@/utils/constants";

const saveObject = vi.fn();
const replaceSubmission = vi.fn();
const notifyError = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ submissionPackageId: "1" }),
}));
vi.mock("@/hooks/api/useObjectStorage", () => ({
  saveObject: (...args: unknown[]) => saveObject(...args),
  deleteDocument: vi.fn(),
}));
vi.mock("@/hooks/api/useSubmissions", () => ({
  useDeleteSubmission: () => ({ mutateAsync: vi.fn() }),
  useReplaceSubmussion: () => ({ mutateAsync: replaceSubmission }),
}));
vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: (...args: unknown[]) => notifyError(...args) },
}));
vi.mock("@/components/Shared/GeoApprovedBadge", () => ({
  GeoApprovedBadge: () => null,
}));
vi.mock("@/components/App/Submission/ItemsTable/DocumentsSubTable", () => ({
  default: () => null,
}));

const submitted = {
  id: 1,
  item_id: 10,
  status: "SUBMITTED",
  minor_version: 1,
  version: 1,
  submitted_by: "Proponent",
  submitted_document: { name: "ipd.pdf", url: "s3/ipd.pdf", folder: "ipds" },
} as unknown as Submission;

function renderRow(acceptedFileTypes?: readonly string[]) {
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <Table>
        <TableBody>
          <Row
            documentSubmission={submitted}
            folderPath="submissions/project/ipds/"
            setIsPendingUpload={vi.fn()}
            acceptedFileTypes={acceptedFileTypes}
          />
        </TableBody>
      </Table>
    </QueryClientProvider>,
  );
  return container.querySelector('input[type="file"]') as HTMLInputElement;
}

const pick = (input: HTMLInputElement, name: string) =>
  fireEvent.change(input, { target: { files: [new File(["x"], name)] } });

describe("Row Replace file types", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveObject.mockResolvedValue("s3/url");
    replaceSubmission.mockResolvedValue({ id: 2 });
  });

  it("refuses a replacement the section does not accept", async () => {
    const input = renderRow(PDF_ONLY_FILE_TYPES);
    expect(input).toHaveAttribute("accept", ".pdf");

    pick(input, "ipd.docx");

    await waitFor(() =>
      expect(notifyError).toHaveBeenCalledWith(
        "Invalid file type. Accepted file types: pdf.",
      ),
    );
    expect(saveObject).not.toHaveBeenCalled();
  });

  it("replaces with a file type the section accepts", async () => {
    pick(renderRow(DEFAULT_ACCEPTED_FILE_TYPES), "table.xls");

    await waitFor(() => expect(replaceSubmission).toHaveBeenCalled());
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("keeps sections without declared types unrestricted", () => {
    expect(renderRow()).not.toHaveAttribute("accept");
  });
});
