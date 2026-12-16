import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ReportUploadSection, StagedFile } from "./ReportUploadSection";

const makeStaged = (id: string, name: string): StagedFile => ({
  id,
  file: new File(["x"], name, { type: "application/pdf" }),
});

const baseProps = {
  heading: "Upload Report",
  description: "Must be unlocked PDF document (i.e., not password protected).",
  acceptedFileTypes: ["pdf"],
  uploadedByName: "Sarah Nguyen",
  files: [] as StagedFile[],
  onAddFiles: vi.fn(),
  onRemoveFile: vi.fn(),
};

describe("ReportUploadSection", () => {
  it("renders the heading, description and accepted-types caption", () => {
    render(<ReportUploadSection {...baseProps} />);
    expect(screen.getByText("Upload Report")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Must be unlocked PDF document (i.e., not password protected).",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Accepted file types: pdf. Max file size: 500 MB."),
    ).toBeInTheDocument();
  });

  it("lists staged files with name, uploaded-by and a Remove action", () => {
    render(
      <ReportUploadSection
        {...baseProps}
        files={[makeStaged("1", "report.pdf")]}
      />,
    );
    expect(screen.getByText("report.pdf")).toBeInTheDocument();
    expect(screen.getByText("Sarah Nguyen")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("calls onRemoveFile when Remove is clicked", () => {
    const onRemoveFile = vi.fn();
    render(
      <ReportUploadSection
        {...baseProps}
        files={[makeStaged("abc", "report.pdf")]}
        onRemoveFile={onRemoveFile}
      />,
    );
    screen.getByRole("button", { name: "Remove" }).click();
    expect(onRemoveFile).toHaveBeenCalledWith("abc");
  });

  it("shows the required error when error is set", () => {
    render(<ReportUploadSection {...baseProps} error />);
    expect(screen.getByText("Please upload a document.")).toBeInTheDocument();
  });

  it("does not show the required error by default", () => {
    render(<ReportUploadSection {...baseProps} />);
    expect(
      screen.queryByText("Please upload a document."),
    ).not.toBeInTheDocument();
  });

  it("shows the configured size limit in the caption", () => {
    render(<ReportUploadSection {...baseProps} maxFileSizeMb={100} />);
    expect(
      screen.getByText("Accepted file types: pdf. Max file size: 100 MB."),
    ).toBeInTheDocument();
  });

  it("keeps the line breaks of a multi-line description", () => {
    render(
      <ReportUploadSection
        {...baseProps}
        description={"Must be a PDF.\nNo password."}
      />,
    );
    expect(screen.getByText(/Must be a PDF\./).textContent).toBe(
      "Must be a PDF.\nNo password.",
    );
  });

  it("lists every configured file type in the caption", () => {
    render(
      <ReportUploadSection {...baseProps} acceptedFileTypes={["pdf", "docx"]} />,
    );
    expect(
      screen.getByText("Accepted file types: pdf, docx. Max file size: 500 MB."),
    ).toBeInTheDocument();
  });
});
it("downloads the selected file under its original name", () => {
  const staged = makeStaged("a", "Annual report.pdf");
  render(<ReportUploadSection {...baseProps} files={[staged]} />);
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:report");
  try {
    screen.getByRole("button", { name: staged.file.name }).click();
    expect(create).toHaveBeenCalledWith(staged.file);
    expect(click.mock.instances[0]).toMatchObject({ download: staged.file.name, href: "blob:report" });
  } finally {
    click.mockRestore();
    create.mockRestore();
  }
});
