import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import { ReactElement } from "react";
import { NewItemTypeForm } from "./NewItemTypeForm";
import { useCreateItemType } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { openModal } from "@/components/Shared/Modals/modalStore";

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useCreateItemType: vi.fn(),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock("@/components/Shared/Modals/modalStore", () => ({ openModal: vi.fn() }));

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("@lexical/html", () => ({ $generateHtmlFromNodes: () => "<p>Intro</p>" }));
vi.mock("@/components/Shared/LexicalEditor/LexicalEditor", () => ({
  default: ({ defaultHtml }: { defaultHtml?: string }) => <div data-testid="intro-default-html">{defaultHtml}</div>,
}));

const mutate = vi.fn();

const item = (id: number, name: string, extra: Partial<AdminItemType> = {}): AdminItemType => ({
  id,
  name,
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: null,
  package_types: [],
  used_folders: [],
  ...extra,
});

const ITEM_TYPES = [
  item(1, "Table of Responses", {
    upload_config: {
      title: "Responses",
      sections: [{ role: "main", label: "Responses table", folder: "responses" }],
    },
  }),
  item(2, "Contact Form", { submission_method: "FORM_SUBMISSION" }),
  item(3, "Management Plan", { built_in_layout: true }),
  item(4, "Geospatial Information", {
    upload_config: { sections: [{ role: "main", label: "Shapefiles", folder: "geospatial" }] },
  }),
];

const renderForm = () => render(<NewItemTypeForm itemTypes={ITEM_TYPES} />);
const typeName = (value: string) => fireEvent.change(screen.getByLabelText("Name"), { target: { value } });
const choose = (combobox: string, option: string) => {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: combobox }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
const continueOn = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));
const create = () => fireEvent.click(screen.getByRole("button", { name: "Create item type" }));
const lastModal = () =>
  vi.mocked(openModal).mock.calls[vi.mocked(openModal).mock.calls.length - 1][0] as ReactElement<
    Record<string, unknown>
  >;

describe("NewItemTypeForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCreateItemType).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("warns that item types are permanent and describes each field", () => {
    renderForm();

    expect(screen.getByText(/they can't be renamed or deleted\. Check the name first\./)).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(
      "Shown to proponents and holders as the section name. Can't be changed later.",
    );
    expect(screen.getByRole("combobox", { name: "Start from" })).toHaveTextContent("Blank");
    expect(screen.getByRole("combobox", { name: "Submission method" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create item type" })).not.toBeInTheDocument();
  });

  it("hides the method when copying, since it comes from the copied item type", () => {
    renderForm();

    choose("Start from", "Contact Form");

    expect(screen.queryByRole("combobox", { name: "Submission method" })).not.toBeInTheDocument();
  });

  it("locks Start from and the method after Continue and shows the layout", () => {
    renderForm();
    typeName("Reports");

    continueOn();

    expect(screen.queryByRole("combobox", { name: "Start from" })).not.toBeInTheDocument();
    expect(within(screen.getByTestId("config-field-start_from")).getByText("Blank")).toBeInTheDocument();
    expect(within(screen.getByTestId("config-field-submission_method")).getByText("Document upload")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start over" })).toBeInTheDocument();
    expect(screen.getByLabelText("Label")).toHaveValue("Reports");
    expect(screen.getByRole("button", { name: "Create item type" })).toBeInTheDocument();
  });

  it("starts over after confirming, clearing the layout and unlocking the fields", () => {
    renderForm();
    typeName("Reports");
    continueOn();

    fireEvent.click(screen.getByRole("button", { name: "Start over" }));

    const modal = lastModal();
    expect(modal.props.title).toBe("Start over?");
    expect(modal.props.description).toBe("The upload layout below will be cleared.");
    expect(modal.props.confirmText).toBe("Start over");
    expect(modal.props.cancelText).toBe("Keep editing");
    expect(screen.getByRole("group", { name: "Section 1" })).toBeInTheDocument();

    act(() => (modal.props.onConfirm as () => void)());

    expect(screen.queryByRole("group", { name: "Section 1" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Start from" })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Reports");
  });

  it("creates a blank document upload item type in one call with its layout", () => {
    renderForm();
    typeName(" Reports ");
    continueOn();

    create();

    expect(mutate).toHaveBeenCalledTimes(1);
    const [variables, callbacks] = mutate.mock.calls[0];
    expect(variables).toEqual({
      data: {
        name: "Reports",
        submission_method: "DOCUMENT_UPLOAD",
        upload_config: {
          kind: "document_upload",
          sections: [{ role: "main", label: "Reports", folder: "reports" }],
        },
      },
    });
    callbacks.onSuccess({ id: 9 });
    expect(notify.success).toHaveBeenCalledWith("Item type created");
    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/item-types" });
  });

  it("copies the method and upload layout of an existing item type", () => {
    renderForm();
    typeName("Responses v2");
    choose("Start from", "Table of Responses");
    continueOn();

    expect(screen.getByLabelText("Label")).toHaveValue("Responses table");
    create();

    expect(mutate.mock.calls[0][0].data).toEqual({
      name: "Responses v2",
      submission_method: "DOCUMENT_UPLOAD",
      upload_config: {
        kind: "document_upload",
        title: "Responses",
        sections: [{ role: "main", label: "Responses table", folder: "responses" }],
      },
    });
  });

  it("creates a form item type without a layout, after the form warning", () => {
    renderForm();
    typeName("Intake form");
    choose("Submission method", "Form");
    continueOn();

    expect(screen.getByText(/A form item type needs a form built into the application\./)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Section 1" })).not.toBeInTheDocument();
    create();

    expect(mutate.mock.calls[0][0].data).toEqual({ name: "Intake form", submission_method: "FORM_SUBMISSION" });
  });

  it.each([
    ["", "Name is required."],
    ["a".repeat(256), "Use 255 characters or fewer."],
    [" table of responses ", "An item type with this name already exists."],
  ])("blocks Create with an inline name error (%#)", (value, message) => {
    renderForm();
    typeName(value);
    continueOn();

    create();

    expect(mutate).not.toHaveBeenCalled();
    expect(within(screen.getByTestId("config-field-name")).getByText(message)).toBeInTheDocument();
    expect(screen.getByText("Fix the fields marked in red before you save.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveFocus();
  });

  it("shows a server error above the buttons, never in a snackbar", () => {
    renderForm();
    typeName("Reports");
    continueOn();
    create();

    act(() => mutate.mock.calls[0][1].onError(new Error("network")));

    expect(screen.getByText("Failed to create the item type")).toBeInTheDocument();
    expect(notify.error).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("goes straight back on Cancel when nothing was entered", () => {
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(openModal).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/item-types" });
  });

  it("asks before leaving when something was entered", () => {
    renderForm();
    typeName("Reports");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(navigate).not.toHaveBeenCalled();
    const modal = lastModal();
    expect(modal.props.title).toBe("Leave without saving?");
    expect(modal.props.description).toBe("This item type won't be created.");
    expect(modal.props.confirmText).toBe("Leave without saving");
    expect(modal.props.cancelText).toBe("Keep editing");
  });

  // R2-12: report-only checks of what copying a built-in or reserved-folder item type does today.
  describe("copying special item types (R2-12)", () => {
    it("copies Management Plan as a default one-section layout, since its layout is coded in the application", () => {
      renderForm();
      typeName("Plan copy");
      choose("Start from", "Management Plan");
      continueOn();

      expect(screen.getAllByRole("group", { name: /Section \d/ })).toHaveLength(1);
      expect(screen.getByLabelText("Label")).toHaveValue("Plan copy");
      expect(screen.getByLabelText("Folder (optional)")).toHaveValue("plan_copy");
    });

    it("copies Geospatial Information with its geospatial folder; the page sends it and the API decides", () => {
      renderForm();
      typeName("Shapes copy");
      choose("Start from", "Geospatial Information");
      continueOn();
      create();

      expect(mutate.mock.calls[0][0].data.upload_config.sections[0].folder).toBe("geospatial");
    });
  });
});
