import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { UploadConfigEditor } from "./UploadConfigEditor";
import { useUpdateItemType } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useUpdateItemType: vi.fn(),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const mutate = vi.fn();
const mockHook = vi.mocked(useUpdateItemType);

const baseItemType: AdminItemType = {
  id: 7,
  name: "Detailed Project Description",
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: null,
  package_types: [{ id: 2, name: "DPD", title: "Detailed Project Description" }],
  used_folders: [],
};

const configured: AdminItemType = {
  ...baseItemType,
  upload_config: {
    kind: "document_upload",
    title: "Document Upload",
    sections: [
      { role: "main", label: "Detailed Project Description", folder: "dpds" },
      { role: "supporting", label: "Supporting Documents", folder: "dpd_supporting" },
    ],
  },
};

const renderEditor = (itemType: AdminItemType, props: Record<string, unknown> = {}) =>
  render(<UploadConfigEditor open itemType={itemType} onClose={vi.fn()} {...props} />);

const lastCall = () => mutate.mock.calls[mutate.mock.calls.length - 1];

describe("UploadConfigEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHook.mockReturnValue({ mutate, isPending: false } as never);
  });

  it("starts a new layout with one main section named after the item type", () => {
    renderEditor(baseItemType);

    expect(screen.getByRole("group", { name: "Section 1" })).toBeInTheDocument();
    expect(screen.getByLabelText("Label")).toHaveValue("Detailed Project Description");
    expect(screen.getByLabelText("Folder")).toHaveValue("detailed_project_description");
    expect(screen.getByText(/built-in layout is used/)).toBeInTheDocument();
    expect(screen.getByText(/Used by Detailed Project Description/)).toBeInTheDocument();
  });

  it("shows an existing layout and previews it", () => {
    renderEditor(configured);

    expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(2);
    const preview = screen.getByTestId("upload-config-preview");
    expect(within(preview).getByText("Document Upload")).toBeInTheDocument();
    expect(within(preview).getByText("Supporting Documents")).toBeInTheDocument();
    expect(within(preview).getByText(/folder dpd_supporting/)).toBeInTheDocument();
  });

  it("adds, reorders and removes sections", () => {
    renderEditor(configured);

    fireEvent.click(screen.getByRole("button", { name: "Add supporting section" }));
    expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "Move section 2 up" }));
    const first = within(screen.getByRole("group", { name: "Section 1" }));
    expect(first.getByLabelText("Label")).toHaveValue("Supporting Documents");

    fireEvent.click(screen.getByRole("button", { name: "Remove section 3" }));
    expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(2);
  });

  it("limits the number of sections", () => {
    renderEditor(configured);

    for (let index = 0; index < 4; index += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Add supporting section" }));
    }

    expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(6);
    expect(screen.getByRole("button", { name: "Add supporting section" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add main section" })).toBeDisabled();
  });

  it("will not save an invalid layout and explains why", () => {
    renderEditor(configured);

    fireEvent.change(within(screen.getByRole("group", { name: "Section 1" })).getByLabelText("Label"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("Required.")).toBeInTheDocument();
  });

  it("requires a main section", () => {
    renderEditor(configured);

    fireEvent.mouseDown(within(screen.getByRole("group", { name: "Section 1" })).getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: "Supporting documents" }));
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("At least one section must be the main document.")).toBeInTheDocument();
  });

  it("saves the accepted file types and max file size of a section", () => {
    renderEditor(baseItemType);

    expect(screen.getByLabelText("Accepted file types")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Accepted file types"), { target: { value: "pdf, " } });
    expect(screen.getByLabelText("Accepted file types")).toHaveValue("pdf, ");
    fireEvent.change(screen.getByLabelText("Max file size (MB)"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    const section = lastCall()[0].data.upload_config.sections[0];
    expect(section.accepted_file_types).toEqual(["pdf"]);
    expect(section.max_file_size_mb).toBe(500);
  });

  it("previews the defaults when no file rules are set", () => {
    renderEditor(baseItemType);

    expect(
      within(screen.getByTestId("upload-config-preview")).getByText(
        "Accepted file types: pdf, doc, docx, xls, xlsx. Max file size: 500 MB.",
      ),
    ).toBeInTheDocument();
  });

  it("will not save an out-of-range max file size", () => {
    renderEditor(baseItemType);

    fireEvent.change(screen.getByLabelText("Max file size (MB)"), { target: { value: "600" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a whole number from 1 to 500.")).toBeInTheDocument();
  });
  it("saves the max files limit and its message", () => {
    renderEditor(baseItemType);

    fireEvent.change(screen.getByLabelText("Max files"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Message when over the limit"), {
      target: { value: "Only one plan per submission." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    const section = lastCall()[0].data.upload_config.sections[0];
    expect(section.max_files).toBe(1);
    expect(section.max_files_message).toBe("Only one plan per submission.");
  });

  it("will not save a max files value above the limit", () => {
    renderEditor(baseItemType);

    fireEvent.change(screen.getByLabelText("Max files"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a whole number from 1 to 20.")).toBeInTheDocument();
  });

  it("shows a built-in layout read-only without any way to save", () => {
    renderEditor({ ...baseItemType, name: "Management Plan", built_in_layout: true });

    expect(screen.getByText(/coded in the application/)).toBeInTheDocument();
    expect(screen.getByText("Management Plan/IEM Terms of Engagement")).toBeInTheDocument();
    expect(screen.getByText(/folder management_plans · up to 1 file/)).toBeInTheDocument();
    expect(screen.getByText(/folder supporting_documents/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save configuration" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Label")).not.toBeInTheDocument();
  });

  it("shows the IEM built-in layout", () => {
    renderEditor({ ...baseItemType, name: "IEM Terms of Engagement", built_in_layout: true });

    expect(screen.getByText("Independent Environmental Monitor Terms of Engagement")).toBeInTheDocument();
    expect(screen.getByText(/folder iems · up to 1 file/)).toBeInTheDocument();
  });

  it("shows the Consultation Record built-in layout shared by both package types", () => {
    renderEditor({ ...baseItemType, name: "Consultation Record(s)", built_in_layout: true });

    expect(screen.getByText("Including Comment Tracker")).toBeInTheDocument();
    expect(screen.getByText(/Main document · folder consultation_records/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save configuration" })).not.toBeInTheDocument();
  });

  it("closes the built-in layout view", () => {
    const onClose = vi.fn();
    renderEditor({ ...baseItemType, name: "Management Plan", built_in_layout: true }, { onClose });

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalled();
  });
  it("saves the cleaned layout and reports success", () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    renderEditor(baseItemType, { onSaved, onClose });

    fireEvent.change(screen.getByLabelText("Description"), { target: { value: " Must be a PDF " } });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    expect(mutate).toHaveBeenCalledTimes(1);
    const [variables, callbacks] = lastCall();
    expect(variables).toEqual({
      itemTypeId: 7,
      data: {
        upload_config: {
          kind: "document_upload",
          sections: [
            {
              role: "main",
              label: "Detailed Project Description",
              description: "Must be a PDF",
              folder: "detailed_project_description",
            },
          ],
        },
      },
    });

    const saved = { ...baseItemType, id: 7 };
    callbacks.onSuccess(saved);
    expect(notify.success).toHaveBeenCalledWith("Upload configuration saved");
    expect(onSaved).toHaveBeenCalledWith(saved);
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the API message when saving fails", () => {
    renderEditor(baseItemType);
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

    const [, callbacks] = lastCall();
    callbacks.onError(new Error("network"));

    expect(notify.error).toHaveBeenCalledWith("Failed to save the upload configuration");
  });

  it("locks folders that already hold documents", () => {
    renderEditor({
      ...configured,
      used_folders: [{ folder: "dpds", count: 3, role: "main" }],
    });

    const first = within(screen.getByRole("group", { name: "Section 1" }));
    expect(first.getByLabelText("Folder")).toBeDisabled();
    expect(first.getByText("3 document(s) uploaded")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove section 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove section 2" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Use built-in layout" })).toBeDisabled();
  });

  it("offers to return to the built-in layout when no documents exist", () => {
    renderEditor(configured);

    fireEvent.click(screen.getByRole("button", { name: "Use built-in layout" }));

    expect(lastCall()[0]).toEqual({ itemTypeId: 7, data: { upload_config: null } });
  });

  it("cannot return to the built-in layout when none is saved", () => {
    renderEditor(baseItemType);

    expect(screen.getByRole("button", { name: "Use built-in layout" })).toBeDisabled();
  });
});
