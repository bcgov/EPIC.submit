import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NewItemTypeDialog } from "./NewItemTypeDialog";
import { useCreateItemType } from "@/hooks/api/usePackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useCreateItemType: vi.fn(),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const mutate = vi.fn();

const geospatial = {
  id: 5,
  name: "Geospatial Information",
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: { sections: [{ role: "main", label: "Shapefiles", folder: "shapes" }] },
  package_types: [],
  used_folders: [],
};
const form = {
  id: 6,
  name: "Contact Form",
  submission_method: "FORM_SUBMISSION",
  upload_config: null,
  package_types: [],
  used_folders: [],
};

const renderDialog = (props: Record<string, unknown> = {}) =>
  render(
    <NewItemTypeDialog
      open
      itemTypes={[geospatial, form]}
      onClose={vi.fn()}
      onCreated={vi.fn()}
      {...props}
    />,
  );

describe("NewItemTypeDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useCreateItemType).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("requires a name", () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Create item type" }));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("Name is required.")).toBeInTheDocument();
  });

  it("rejects a name that exists, ignoring case", () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " geospatial information " } });
    fireEvent.click(screen.getByRole("button", { name: "Create item type" }));

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("An item type with this name already exists.")).toBeInTheDocument();
  });

  it("creates a document upload item type with a starting layout", () => {
    const onCreated = vi.fn();
    renderDialog({ onCreated });

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " Table of Responses " } });
    fireEvent.click(screen.getByRole("button", { name: "Create item type" }));

    const [variables, callbacks] = mutate.mock.calls[0];
    expect(variables).toEqual({
      data: {
        name: "Table of Responses",
        submission_method: "DOCUMENT_UPLOAD",
        upload_config: {
          sections: [
            { role: "main", label: "Table of Responses", folder: "table_of_responses" },
          ],
        },
      },
    });

    const created = { id: 9, name: "Table of Responses" };
    callbacks.onSuccess(created);
    expect(notify.success).toHaveBeenCalledWith("Item type created");
    expect(onCreated).toHaveBeenCalledWith(created);
  });

  it("creates a form item type without an upload configuration", () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Intake form" } });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Submission method" }));
    fireEvent.click(screen.getByRole("option", { name: "Form submission" }));
    fireEvent.click(screen.getByRole("button", { name: "Create item type" }));

    expect(mutate.mock.calls[0][0]).toEqual({
      data: { name: "Intake form", submission_method: "FORM_SUBMISSION" },
    });
  });

  it("warns that a form item type needs a form built into the application", () => {
    renderDialog();
    expect(screen.queryByText(/needs a form built into the application/)).not.toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Submission method" }));
    fireEvent.click(screen.getByRole("option", { name: "Form submission" }));

    expect(screen.getByText(/needs a form built into the application/)).toBeInTheDocument();
  });

  it("shows the API message when creating fails", () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Reports" } });
    fireEvent.click(screen.getByRole("button", { name: "Create item type" }));

    mutate.mock.calls[0][1].onError(new Error("x"));

    expect(notify.error).toHaveBeenCalledWith("Failed to create the item type");
  });

  it("copies the method and upload configuration of an existing item type", () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Shapes v2" } });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Copy from" }));
    fireEvent.click(screen.getByRole("option", { name: "Geospatial Information" }));
    fireEvent.click(screen.getByRole("button", { name: "Create item type" }));

    expect(mutate.mock.calls[0][0]).toEqual({
      data: {
        name: "Shapes v2",
        submission_method: "DOCUMENT_UPLOAD",
        upload_config: geospatial.upload_config,
      },
    });
  });

  it("copies a form item type without an upload configuration", () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Contact Form 2" } });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Copy from" }));
    fireEvent.click(screen.getByRole("option", { name: "Contact Form" }));
    fireEvent.click(screen.getByRole("button", { name: "Create item type" }));

    expect(mutate.mock.calls[0][0]).toEqual({
      data: { name: "Contact Form 2", submission_method: "FORM_SUBMISSION" },
    });
  });
});
