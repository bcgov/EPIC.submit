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

const renderDialog = (props: Record<string, unknown> = {}) =>
  render(
    <NewItemTypeDialog
      open
      existingNames={["Geospatial Information"]}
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

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Contact form" } });
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Submission method" }));
    fireEvent.click(screen.getByRole("option", { name: "Form submission" }));
    fireEvent.click(screen.getByRole("button", { name: "Create item type" }));

    expect(mutate.mock.calls[0][0]).toEqual({
      data: { name: "Contact form", submission_method: "FORM_SUBMISSION" },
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
});
