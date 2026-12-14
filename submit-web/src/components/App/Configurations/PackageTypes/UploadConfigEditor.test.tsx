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

const editorMocks = vi.hoisted(() => ({ html: "<p>Intro</p>" }));

vi.mock("@lexical/html", () => ({
  $generateHtmlFromNodes: () => editorMocks.html,
}));

// Stand-in for the rich text editor: shows what it was given and lets a test "type" the HTML.
vi.mock("@/components/Shared/LexicalEditor/LexicalEditor", () => ({
  default: ({
    label,
    defaultHtml,
    errorMsg,
    onChange,
  }: {
    label?: string;
    defaultHtml?: string;
    errorMsg?: string;
    onChange: (state: unknown, editor: { read: (callback: () => void) => void }) => void;
  }) => (
    <div>
      <span>{label}</span>
      <div data-testid="intro-default-html">{defaultHtml}</div>
      <button onClick={() => onChange({}, { read: (callback) => callback() })}>
        type introduction
      </button>
      {errorMsg && <p>{errorMsg}</p>}
    </div>
  ),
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
    expect(screen.getByText(/Upload not configured/)).toBeInTheDocument();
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
    expect(screen.getByRole("button", { name: "Remove configuration" })).toBeDisabled();
  });

  it("offers to remove the configuration when no documents exist", () => {
    renderEditor(configured);

    fireEvent.click(screen.getByRole("button", { name: "Remove configuration" }));

    expect(lastCall()[0]).toEqual({ itemTypeId: 7, data: { upload_config: null } });
  });

  it("cannot remove the configuration when none is saved", () => {
    renderEditor(baseItemType);

    expect(screen.getByRole("button", { name: "Remove configuration" })).toBeDisabled();
  });

  it("previews a multi-line description with its line breaks", () => {
    renderEditor({
      ...configured,
      upload_config: {
        sections: [
          {
            role: "main",
            label: "Upload Engagement Plan",
            folder: "engagement_plans",
            description: "Must be unlocked PDF.\nAny proposed changes must be in tracked changes.",
          },
        ],
      },
    });

    const description = within(screen.getByTestId("upload-config-preview")).getByText(
      /Must be unlocked PDF\./,
    );
    expect(description.textContent).toBe(
      "Must be unlocked PDF.\nAny proposed changes must be in tracked changes.",
    );
    expect(description).toHaveStyle({ whiteSpace: "pre-line" });
  });

  describe("introduction", () => {
    it("is shown above the section title", () => {
      renderEditor(baseItemType);

      const intro = screen.getByText("Introduction");
      const title = screen.getByLabelText("Section title");
      expect(
        intro.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("loads the saved rich text into the editor", () => {
      renderEditor({
        ...configured,
        upload_config: { ...configured.upload_config!, intro: "<p>Saved <b>intro</b></p>" },
      });

      expect(screen.getByTestId("intro-default-html")).toHaveTextContent("<p>Saved <b>intro</b></p>");
    });

    it("loads plain text from an older config as paragraphs", () => {
      renderEditor({
        ...configured,
        upload_config: { ...configured.upload_config!, intro: "Line one\nLine two" },
      });

      expect(screen.getByTestId("intro-default-html")).toHaveTextContent(
        "<p>Line one</p><p>Line two</p>",
      );
    });

    it("saves the introduction as HTML, with its link", () => {
      editorMocks.html = '<p>See the <a href="https://example.com/guide.pdf">guide</a>.</p>';
      renderEditor(configured);

      fireEvent.click(screen.getByRole("button", { name: "type introduction" }));
      fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

      expect(lastCall()[0].data.upload_config.intro).toBe(editorMocks.html);
    });

    it("does not save an introduction that is only an empty paragraph", () => {
      editorMocks.html = "<p><br></p>";
      renderEditor({
        ...configured,
        upload_config: { ...configured.upload_config!, intro: "<p>Old</p>" },
      });

      fireEvent.click(screen.getByRole("button", { name: "type introduction" }));
      fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

      expect(lastCall()[0].data.upload_config).not.toHaveProperty("intro");
    });

    it("refuses to save an introduction over the length limit", () => {
      editorMocks.html = `<p>${"a".repeat(5000)}</p>`;
      renderEditor(configured);

      fireEvent.click(screen.getByRole("button", { name: "type introduction" }));
      fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));

      expect(mutate).not.toHaveBeenCalled();
      expect(
        screen.getByText("Use 5000 characters or fewer, formatting included."),
      ).toBeInTheDocument();
    });

    it("previews the introduction with its link above the title", () => {
      renderEditor({
        ...configured,
        upload_config: {
          ...configured.upload_config!,
          intro: '<p>Read the <a href="https://example.com/guide.pdf">guide</a>.</p>',
        },
      });

      const preview = within(screen.getByTestId("upload-config-preview"));
      const link = preview.getByRole("link", { name: "guide" });
      expect(link).toHaveAttribute("href", "https://example.com/guide.pdf");
      const title = preview.getByText("Document Upload");
      expect(
        link.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });
});