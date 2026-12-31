import { describe, it, expect, vi } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { PackageTypePreview, PreviewItem } from "./PackageTypePreview";
import { PreviewDialog } from "./PreviewDialog";
import { AdminItemType } from "@/models/PackageTypeAdmin";

const itemType = (id: number, name: string, extra: Partial<AdminItemType> = {}): AdminItemType => ({
  id,
  name,
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: null,
  package_types: [],
  used_folders: [],
  ...extra,
});

const ITEMS: PreviewItem[] = [
  {
    itemType: itemType(1, "Detailed Project Description", {
      upload_config: {
        sections: [
          { role: "main", label: "Detailed Project Description", folder: "dpds" },
          { role: "supporting", label: "Supporting Doc 1", folder: "dpd_supporting" },
        ],
      },
    }),
    isRequired: true,
  },
  { itemType: itemType(2, "Table of Responses"), isRequired: true },
  { itemType: itemType(3, "Readiness Decision Proponent Checklist", { submission_method: "FORM_SUBMISSION" }), isRequired: false },
];

const renderPreview = (props: Partial<Parameters<typeof PackageTypePreview>[0]> = {}) =>
  render(
    <PackageTypePreview
      typeName="DPD"
      title="Detailed Project Description"
      phaseLabel={null}
      phaseName="Readiness Decision"
      approvalType="B"
      items={ITEMS}
      {...props}
    />,
  );

describe("PackageTypePreview", () => {
  it("shows the sample project, the work and the package title with its status", () => {
    renderPreview();

    expect(screen.getByText("Copper Mine")).toBeInTheDocument();
    expect(screen.getByText("Mineral Mines Ltd")).toBeInTheDocument();
    expect(screen.getByText("Copper Mine Assessment")).toBeInTheDocument();
    expect(screen.getAllByText("Detailed Project Description").length).toBeGreaterThan(0);
    expect(screen.getByText("Status:")).toBeInTheDocument();
    expect(screen.getByText("New Submission")).toBeInTheDocument();
    expect(screen.getByText("Submitted on:")).toBeInTheDocument();
    expect(screen.getByText("Submission History")).toBeInTheDocument();
  });

  it("lists the item types in order with a sample document per upload section", () => {
    renderPreview();

    expect(screen.getByText("Detailed Project Description.pdf")).toBeInTheDocument();
    expect(screen.getByText("Supporting Doc 1.pdf")).toBeInTheDocument();
    expect(screen.getByText("Table of Responses.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("Smith, Jane")).toHaveLength(3);
    expect(screen.getAllByRole("button", { name: /Request Update/ })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Verify" })).toHaveLength(3);
  });

  it("marks an item that is not required as optional and offers View for a form", () => {
    renderPreview();

    const checklist = screen.getByText(/Readiness Decision Proponent Checklist/).closest("tr") as HTMLElement;
    expect(within(checklist).getByText("(optional)")).toBeInTheDocument();
    expect(within(checklist).getByText("View")).toBeInTheDocument();
  });

  it("shows the empty update requests panel and the review buttons of the approval type", () => {
    renderPreview({ approvalType: "C" });

    expect(screen.getByText("No sections have been flagged for update.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save & Exit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Acknowledge Submission Receipt" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Not Approved" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Approve Submission" })).toBeDisabled();
  });

  it("shows an optional acknowledge button for any approval type A package type", () => {
    renderPreview({ approvalType: "A" });

    expect(screen.getByRole("button", { name: /Acknowledge Submission Receipt \(optional\)/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Not Approved" })).not.toBeInTheDocument();
  });

  it("shows no Verify or review buttons without an approval type", () => {
    renderPreview({ approvalType: "" });

    expect(screen.queryByRole("button", { name: "Verify" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Acknowledge/ })).not.toBeInTheDocument();
  });

  it("uses the phase label in the title when one is set", () => {
    renderPreview({ phaseLabel: "Readiness Decision" });

    expect(screen.getByText("Submitting documents for Readiness Decision")).toBeInTheDocument();
  });

  it("asks for item types when there are none", () => {
    renderPreview({ items: [] });

    expect(screen.getByText("Add item types to see them here.")).toBeInTheDocument();
  });
});

describe("PreviewDialog", () => {
  it("explains it uses sample data, ignores clicks inside and closes", () => {
    const onClose = vi.fn();
    const inner = vi.fn();
    render(
      <PreviewDialog open title="Preview: DPD" onClose={onClose}>
        <button type="button" onClick={inner}>
          Inside
        </button>
      </PreviewDialog>,
    );

    expect(screen.getByText(/This preview uses sample data/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Inside" }));
    expect(inner).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Close preview" }));
    expect(onClose).toHaveBeenCalled();
  });
});
