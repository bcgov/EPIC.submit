import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { ReactElement } from "react";
import { EditItemTypeForm } from "./EditItemTypeForm";
import { ItemTypeView } from "./ItemTypeView";
import { useUpdateItemType } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { openModal } from "@/components/Shared/Modals/modalStore";

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useUpdateItemType: vi.fn(),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock("@/components/Shared/Modals/modalStore", () => ({ openModal: vi.fn() }));

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("../PackageTypes/ChangeMethodDialog", () => ({
  ChangeMethodDialog: ({ itemType }: { itemType: AdminItemType }) => (
    <div role="dialog">Change method dialog for {itemType.name}</div>
  ),
}));

const editorMocks = vi.hoisted(() => ({ html: "<p>Intro</p>" }));
vi.mock("@lexical/html", () => ({
  $generateHtmlFromNodes: () => editorMocks.html,
}));

// Stand-in for the rich text editor: shows what it was given and lets a test "type" the HTML.
vi.mock("@/components/Shared/LexicalEditor/LexicalEditor", () => ({
  default: ({
    defaultHtml,
    onChange,
  }: {
    defaultHtml?: string;
    onChange: (state: unknown, editor: { read: (callback: () => void) => void }) => void;
  }) => (
    <div>
      <div data-testid="intro-default-html">{defaultHtml}</div>
      <button type="button" onClick={() => onChange({}, { read: (callback) => callback() })}>
        type introduction
      </button>
    </div>
  ),
}));

const mutate = vi.fn();

const baseItemType: AdminItemType = {
  id: 7,
  name: "Detailed Project Description",
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: null,
  package_types: [{ id: 2, name: "DPD", title: "Detailed Project Description" }],
  used_folders: [],
  item_count: 0,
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

const renderForm = (itemType: AdminItemType) => render(<EditItemTypeForm itemType={itemType} />);
const lastCall = () => mutate.mock.calls[mutate.mock.calls.length - 1];
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
const lastModal = () =>
  vi.mocked(openModal).mock.calls[vi.mocked(openModal).mock.calls.length - 1][0] as ReactElement<
    Record<string, unknown>
  >;

describe("EditItemTypeForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    editorMocks.html = "<p>Intro</p>";
    vi.mocked(useUpdateItemType).mockReturnValue({ mutate, isPending: false } as never);
  });

  describe("details", () => {
    it("shows the name and method as text, with the notices", () => {
      renderForm(baseItemType);

      expect(within(screen.getByTestId("config-field-name")).getByText("Detailed Project Description")).toBeInTheDocument();
      expect(screen.getByText("Item type names can't be changed.")).toBeInTheDocument();
      expect(screen.getByText("Document upload")).toBeInTheDocument();
      expect(screen.getByText(/Used by Detailed Project Description\. Changes apply/)).toBeInTheDocument();
      expect(
        screen.getByText(/This item type has no upload layout yet, so proponents and holders can't upload/),
      ).toBeInTheDocument();
    });

    it("opens the change method dialog when no package contains the item type", () => {
      renderForm(baseItemType);

      fireEvent.click(screen.getByRole("button", { name: "Change method" }));

      expect(screen.getByText("Change method dialog for Detailed Project Description")).toBeInTheDocument();
    });

    it("keeps a locked Change method focusable and explains why in its tooltip", async () => {
      renderForm({ ...configured, item_count: 3 });

      const button = screen.getByRole("button", { name: "Change method" });
      expect(button).not.toBeDisabled();
      expect(button).toHaveAttribute("aria-disabled", "true");
      button.focus();
      expect(button).toHaveFocus();

      fireEvent.click(button);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      fireEvent.mouseOver(button);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        "3 packages contain this item type, so its method can't change.",
      );
      expect(button).toHaveAccessibleDescription(
        "3 packages contain this item type, so its method can't change.",
      );
      expect(button).toHaveAccessibleName("Change method");
    });

    it("uses the singular when one package contains the item type", async () => {
      renderForm({ ...configured, item_count: 1 });

      fireEvent.mouseOver(screen.getByRole("button", { name: "Change method" }));

      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        "1 package contains this item type, so its method can't change.",
      );
    });
  });

  describe("upload layout", () => {
    it("starts with one main section named after the item type when none is saved", () => {
      renderForm(baseItemType);

      expect(screen.getByRole("group", { name: "Section 1" })).toBeInTheDocument();
      expect(screen.getByLabelText("Label")).toHaveValue("Detailed Project Description");
      expect(screen.getByLabelText("Folder (optional)")).toHaveValue("detailed_project_description");
    });

    it("shows an existing layout and previews it", () => {
      renderForm(configured);

      expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(2);
      const preview = screen.getByTestId("upload-config-preview");
      expect(within(preview).getByText("Document Upload")).toBeInTheDocument();
      expect(within(preview).getByText(/folder dpd_supporting/)).toBeInTheDocument();
    });

    it("describes each field by its helper text, without Optional in the helper", () => {
      renderForm(configured);

      const first = within(screen.getByRole("group", { name: "Section 1" }));
      expect(first.getByLabelText("Max files (optional)")).toHaveAccessibleDescription(
        "Up to 20. Use 1 for a single file. Leave blank for no limit.",
      );
      expect(first.getByLabelText("Folder (optional)")).toHaveAccessibleDescription(
        "Where the files are stored. Can't be changed once documents are uploaded. Leave blank for detailed_project_description.",
      );
      expect(screen.queryByText(/Optional\./)).not.toBeInTheDocument();
    });

    it("adds, reorders and removes sections", () => {
      renderForm(configured);

      fireEvent.click(screen.getByRole("button", { name: "Add supporting section" }));
      expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(3);

      fireEvent.click(screen.getByRole("button", { name: "Move section 2 up" }));
      expect(within(screen.getByRole("group", { name: "Section 1" })).getByLabelText("Label")).toHaveValue(
        "Supporting Documents",
      );

      fireEvent.click(screen.getByRole("button", { name: "Remove section 3" }));
      expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(2);
    });

    it("limits the number of sections", () => {
      renderForm(configured);

      for (let index = 0; index < 4; index += 1) {
        fireEvent.click(screen.getByRole("button", { name: "Add supporting section" }));
      }

      expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(6);
      expect(screen.getByRole("button", { name: "Add supporting section" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Add main section" })).toBeDisabled();
    });

    it("locks sections that already hold documents", () => {
      renderForm({ ...configured, used_folders: [{ folder: "dpds", count: 3, role: "main" }] });

      const first = within(screen.getByRole("group", { name: "Section 1" }));
      expect(first.getByLabelText("Folder (optional)")).toBeDisabled();
      expect(first.getByRole("combobox", { name: "Role" })).toHaveAttribute("aria-disabled", "true");
      expect(first.getByText("3 documents uploaded")).toBeInTheDocument();
      expect(
        first.getByText(
          "Documents are uploaded here, so this section can't be removed and its role and folder are locked.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Remove section 1" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Remove section 2" })).toBeEnabled();
    });

    it("uses the singular for one uploaded document", () => {
      renderForm({ ...configured, used_folders: [{ folder: "dpds", count: 1, role: "main" }] });

      expect(screen.getByText("1 document uploaded")).toBeInTheDocument();
    });

    it("previews the defaults when no file rules are set", () => {
      renderForm(baseItemType);

      expect(
        within(screen.getByTestId("upload-config-preview")).getByText(
          "Accepted file types: pdf, doc, docx, xls, xlsx. Max file size: 500 MB.",
          { normalizer: (text) => text.replace(/\s+/g, " ").trim() },
        ),
      ).toBeInTheDocument();
    });

    it("previews a multi-line description with its line breaks", () => {
      renderForm({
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

      const description = within(screen.getByTestId("upload-config-preview")).getByText(/Must be unlocked PDF\./);
      expect(description.textContent).toBe("Must be unlocked PDF.\nAny proposed changes must be in tracked changes.");
      expect(description).toHaveStyle({ whiteSpace: "pre-line" });
    });
  });

  describe("introduction", () => {
    it("loads the saved rich text into the editor", () => {
      renderForm({ ...configured, upload_config: { ...configured.upload_config!, intro: "<p>Saved <b>intro</b></p>" } });

      expect(screen.getByTestId("intro-default-html")).toHaveTextContent("<p>Saved <b>intro</b></p>");
      expect(screen.getByRole("group", { name: "Introduction (optional)" })).toHaveAccessibleDescription(
        /Use the link button to add a link\. Links open in a new tab\./,
      );
    });

    it("loads plain text from an older config as paragraphs", () => {
      renderForm({ ...configured, upload_config: { ...configured.upload_config!, intro: "Line one\nLine two" } });

      expect(screen.getByTestId("intro-default-html")).toHaveTextContent("<p>Line one</p><p>Line two</p>");
    });

    it("saves the introduction as HTML, with its link", () => {
      editorMocks.html = '<p>See the <a href="https://example.com/guide.pdf">guide</a>.</p>';
      renderForm(configured);

      fireEvent.click(screen.getByRole("button", { name: "type introduction" }));
      save();

      expect(lastCall()[0].data.upload_config.intro).toBe(editorMocks.html);
    });

    it("does not save an introduction that is only an empty paragraph", () => {
      editorMocks.html = "<p><br></p>";
      renderForm({ ...configured, upload_config: { ...configured.upload_config!, intro: "<p>Old</p>" } });

      fireEvent.click(screen.getByRole("button", { name: "type introduction" }));
      save();

      expect(lastCall()[0].data.upload_config).not.toHaveProperty("intro");
    });

    it("refuses to save an introduction over the length limit, showing the error as text", () => {
      editorMocks.html = `<p>${"a".repeat(5000)}</p>`;
      renderForm(configured);

      fireEvent.click(screen.getByRole("button", { name: "type introduction" }));
      save();

      expect(mutate).not.toHaveBeenCalled();
      expect(screen.getByText("Use 5000 characters or fewer, formatting included.")).toBeInTheDocument();
    });
  });

  describe("saving", () => {
    it("saves the cleaned layout and goes back to the list", () => {
      renderForm(baseItemType);

      fireEvent.change(screen.getByLabelText("Description (optional)"), { target: { value: " Must be a PDF " } });
      save();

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
      callbacks.onSuccess({ ...baseItemType });
      expect(notify.success).toHaveBeenCalledWith("Upload layout saved");
      expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/item-types" });
    });

    it("saves the file rules of a section", () => {
      renderForm(baseItemType);

      fireEvent.change(screen.getByLabelText("Accepted file types (optional)"), { target: { value: "pdf, " } });
      expect(screen.getByLabelText("Accepted file types (optional)")).toHaveValue("pdf, ");
      fireEvent.change(screen.getByLabelText("Max file size (MB) (optional)"), { target: { value: "500" } });
      fireEvent.change(screen.getByLabelText("Max files (optional)"), { target: { value: "1" } });
      fireEvent.change(screen.getByLabelText("Message when over the limit (optional)"), {
        target: { value: "Only one plan per submission." },
      });
      save();

      const section = lastCall()[0].data.upload_config.sections[0];
      expect(section.accepted_file_types).toEqual(["pdf"]);
      expect(section.max_file_size_mb).toBe(500);
      expect(section.max_files).toBe(1);
      expect(section.max_files_message).toBe("Only one plan per submission.");
    });

    it("shows errors inline, lists layout errors above the buttons and focuses the first invalid field", () => {
      renderForm(configured);

      const label = within(screen.getByRole("group", { name: "Section 1" })).getByLabelText("Label");
      fireEvent.change(label, { target: { value: "" } });
      fireEvent.mouseDown(within(screen.getByRole("group", { name: "Section 1" })).getByRole("combobox", { name: "Role" }));
      fireEvent.click(screen.getByRole("option", { name: "Supporting documents" }));
      save();

      expect(mutate).not.toHaveBeenCalled();
      expect(screen.getByText("Required.")).toBeInTheDocument();
      expect(label).toHaveAccessibleDescription(/Required\./);
      const alert = screen.getByText("Fix the fields marked in red before you save.").closest("[role=alert]") as HTMLElement;
      expect(alert).toHaveTextContent("At least one section must be the main document.");
      expect(label).toHaveFocus();
    });

    it("rejects out-of-range numbers", () => {
      renderForm(baseItemType);

      fireEvent.change(screen.getByLabelText("Max file size (MB) (optional)"), { target: { value: "600" } });
      fireEvent.change(screen.getByLabelText("Max files (optional)"), { target: { value: "50" } });
      save();

      expect(mutate).not.toHaveBeenCalled();
      expect(screen.getByText("Enter a whole number from 1 to 500.")).toBeInTheDocument();
      expect(screen.getByText("Enter a whole number from 1 to 20.")).toBeInTheDocument();
    });

    it("shows a server error in the alert above the buttons, not in a snackbar", () => {
      renderForm(baseItemType);
      save();

      act(() => lastCall()[1].onError(new Error("network")));

      expect(screen.getByText("Failed to save the upload layout")).toBeInTheDocument();
      expect(notify.error).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe("cancel", () => {
    it("goes straight back when nothing changed", () => {
      renderForm(configured);

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(openModal).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/item-types" });
    });

    it("asks before discarding changes", () => {
      renderForm(configured);

      fireEvent.change(screen.getByLabelText("Section title (optional)"), { target: { value: "New title" } });
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(navigate).not.toHaveBeenCalled();
      const modal = lastModal();
      expect(modal.props.title).toBe("Leave without saving?");
      expect(modal.props.description).toBe("Your changes to this item type will be lost.");
      expect(modal.props.confirmText).toBe("Leave without saving");
      expect(modal.props.cancelText).toBe("Keep editing");
      (modal.props.onConfirm as () => void)();
      expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/item-types" });
    });
  });

  describe("remove layout", () => {
    it("is not offered when no layout is saved", () => {
      renderForm(baseItemType);

      expect(screen.queryByRole("button", { name: "Remove layout" })).not.toBeInTheDocument();
    });

    it("confirms first, naming the package types it affects, then removes the layout", () => {
      renderForm(configured);

      fireEvent.click(screen.getByRole("button", { name: "Remove layout" }));

      expect(mutate).not.toHaveBeenCalled();
      const modal = lastModal();
      expect(modal.props.title).toBe("Remove the upload layout?");
      expect(modal.props.description).toBe(
        "Proponents and holders won't be able to upload files to Detailed Project Description until a new layout is saved. This affects every package type that uses it: Detailed Project Description.",
      );
      expect(modal.props.confirmText).toBe("Remove layout");
      expect(modal.props.confirmButtonColor).toBe("error");
      expect(modal.props.cancelText).toBe("Cancel");

      (modal.props.onConfirm as () => void)();
      expect(lastCall()[0]).toEqual({ itemTypeId: 7, data: { upload_config: null } });
      lastCall()[1].onSuccess({ ...configured, upload_config: null });
      expect(notify.success).toHaveBeenCalledWith("Upload layout removed");
    });

    it("stays visible but locked when documents were uploaded with the layout", async () => {
      renderForm({ ...configured, used_folders: [{ folder: "dpds", count: 2, role: "main" }] });

      const button = screen.getByRole("button", { name: "Remove layout" });
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
      expect(openModal).not.toHaveBeenCalled();

      fireEvent.mouseOver(button);
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        "Documents were uploaded with this layout, so it can't be removed.",
      );
    });
  });

  describe("form item types", () => {
    it("show the form warning and no layout", () => {
      renderForm({ ...baseItemType, submission_method: "FORM_SUBMISSION" });

      expect(screen.getByText(/A form item type needs a form built into the application\./)).toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Section 1" })).not.toBeInTheDocument();
      expect(screen.queryByText(/has no upload layout yet/)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    });
  });
});

describe("ItemTypeView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const builtIn = (name: string): AdminItemType => ({ ...baseItemType, name, built_in_layout: true });

  it("shows a built-in layout read-only", () => {
    render(<ItemTypeView itemType={builtIn("Management Plan")} />);

    expect(screen.getByText(/what proponents and holders see today/)).toBeInTheDocument();
    expect(screen.getByText("Management Plan/IEM Terms of Engagement")).toBeInTheDocument();
    expect(screen.getByText(/folder management_plans · up to 1 file/)).toBeInTheDocument();
    expect(screen.getByText(/^Message when over the limit:/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  });

  it("shows the IEM and Consultation Record built-in layouts", () => {
    const { unmount } = render(<ItemTypeView itemType={builtIn("IEM Terms of Engagement")} />);
    expect(screen.getByText("Independent Environmental Monitor Terms of Engagement")).toBeInTheDocument();
    unmount();

    render(<ItemTypeView itemType={builtIn("Consultation Record(s)")} />);
    expect(screen.getByText("Including Comment Tracker")).toBeInTheDocument();
    expect(screen.getByText(/Main document · folder consultation_records/)).toBeInTheDocument();
  });

  it("goes back to the item types", () => {
    render(<ItemTypeView itemType={builtIn("Management Plan")} />);

    fireEvent.click(screen.getByRole("button", { name: "Back to item types" }));

    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/item-types" });
  });
});

describe("EditItemTypeForm: preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useUpdateItemType).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("previews the unsaved layout without saving it", () => {
    renderForm(configured);

    fireEvent.change(within(screen.getByRole("group", { name: "Section 1" })).getByLabelText("Label"), {
      target: { value: "Unsaved label" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview item" }));

    const preview = within(screen.getByTestId("preview-content"));
    expect(preview.getAllByText("Unsaved label").length).toBeGreaterThan(0);
    expect(preview.getAllByText("Supporting Documents").length).toBeGreaterThan(0);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("is not offered for a form item type", () => {
    renderForm({ ...baseItemType, submission_method: "FORM_SUBMISSION" });

    expect(screen.queryByRole("button", { name: "Preview item" })).not.toBeInTheDocument();
  });
});