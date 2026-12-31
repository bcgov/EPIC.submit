import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ItemTypePreview } from "./ItemTypePreview";
import { ItemTypePreviewButton } from "./ItemTypePreviewButton";
import { UploadConfig } from "@/models/PackageTypeAdmin";

const CONFIG: UploadConfig = {
  title: "Report Upload",
  intro: '<p>Read the <a href="https://example.com/guide.pdf">guide</a>.</p>',
  sections: [
    {
      role: "main",
      label: "Report or Recurring Submission",
      description: "The report or notification.",
      folder: "reports",
      table_header: "Report files",
      accepted_file_types: ["pdf"],
    },
    { role: "supporting", label: "Supporting Documents", folder: "supporting", table_header: "Supporting files" },
  ],
};

describe("ItemTypePreview", () => {
  it("shows each upload section with its heading, help, dropzone and file rules", () => {
    render(<ItemTypePreview name="Report" config={CONFIG} />);

    expect(screen.getByText("Report Upload")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "guide" })).toBeInTheDocument();
    expect(screen.getByText("Report or Recurring Submission")).toBeInTheDocument();
    expect(screen.getByText("The report or notification.")).toBeInTheDocument();
    expect(screen.getByText("Accepted file types: pdf. Max file size: 500 MB.")).toBeInTheDocument();
    expect(screen.getByText("Supporting Documents")).toBeInTheDocument();
    expect(screen.getByText("Accepted file types: pdf, doc, docx, xls, xlsx. Max file size: 500 MB.")).toBeInTheDocument();
    expect(screen.getAllByText(/Drag and Drop/)).toHaveLength(2);
  });

  it("shows a sample file under each section, using the table header when set", () => {
    render(<ItemTypePreview name="Report" config={CONFIG} />);

    expect(screen.getByText("Report or Recurring Submission.pdf")).toBeInTheDocument();
    expect(screen.getByText("Supporting files")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Submit to EAO" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("uses the default title and helper text when the layout leaves them blank", () => {
    render(<ItemTypePreview name="Report" config={{ sections: [{ role: "main", label: "Report" }] }} />);

    expect(screen.getByText("Document(s) Upload")).toBeInTheDocument();
    expect(screen.getByText(/Must be unlocked PDF document/)).toBeInTheDocument();
  });

  it("leaves Upload out of the table header taken from the label", () => {
    render(
      <ItemTypePreview
        name="Report"
        config={{ sections: [{ role: "main", label: "Upload Engagement Plan", folder: "engagement_plans" }] }}
      />,
    );

    expect(screen.getByText("Upload Engagement Plan", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Engagement Plan", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Engagement Plan.pdf")).toBeInTheDocument();
  });

  it("shows the section label as the heading without adding another Upload", () => {
    render(
      <ItemTypePreview
        name="Report"
        config={{ sections: [
            { role: "main", label: "Upload Engagement Plan", folder: "engagement_plans", table_header: "Plans" },
          ] }}
      />,
    );

    expect(screen.getByText("Upload Engagement Plan", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText("Upload Upload Engagement Plan")).not.toBeInTheDocument();
  });

  it("leaves Upload out of the table header taken from the label", () => {
    render(
      <ItemTypePreview
        name="Report"
        config={{ sections: [{ role: "main", label: "Upload Engagement Plan", folder: "engagement_plans" }] }}
      />,
    );

    expect(screen.getByText("Upload Engagement Plan", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Engagement Plan", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Engagement Plan.pdf")).toBeInTheDocument();
  });

  it("shows the section label as the heading without adding another Upload", () => {
    render(
      <ItemTypePreview
        name="Report"
        config={{ sections: [
            { role: "main", label: "Upload Engagement Plan", folder: "engagement_plans", table_header: "Plans" },
          ] }}
      />,
    );

    expect(screen.getByText("Upload Engagement Plan", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText("Upload Upload Engagement Plan")).not.toBeInTheDocument();
  });
});

describe("ItemTypePreviewButton", () => {
  it("opens the preview of the layout it was given and closes it", () => {
    render(<ItemTypePreviewButton name="Report" config={CONFIG} />);

    fireEvent.click(screen.getByRole("button", { name: "Preview item" }));
    expect(screen.getByText("Preview: Report")).toBeInTheDocument();
    expect(screen.getByText("Report or Recurring Submission")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(screen.queryByText("Preview: Report")).not.toBeInTheDocument();
  });
});
