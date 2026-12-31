import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { ChangeMethodDialog } from "./ChangeMethodDialog";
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

const itemType = (overrides: Partial<AdminItemType> = {}): AdminItemType => ({
  id: 7,
  name: "Table of Responses",
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: { sections: [{ role: "main", label: "Table of Responses", folder: "tor" }] },
  package_types: [{ id: 2, name: "DPD", title: "Detailed Project Description" }],
  used_folders: [],
  item_count: 0,
  ...overrides,
});

const renderDialog = (overrides: Partial<AdminItemType> = {}, props: Record<string, unknown> = {}) =>
  render(
    <ChangeMethodDialog open itemType={itemType(overrides)} onClose={vi.fn()} onSaved={vi.fn()} {...props} />,
  );

describe("ChangeMethodDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useUpdateItemType).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("offers the other method and warns that the layout is removed", () => {
    renderDialog();

    expect(screen.getByRole("combobox", { name: "New submission method" })).toHaveTextContent("Form");
    expect(
      screen.getByText(
        "The upload layout of this item type is removed. A form item type needs a form built into the application. Without one, the section opens an empty page for proponents and holders.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Used by Detailed Project Description/)).toBeInTheDocument();
  });

  it("switches a document upload item type to a form", () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    renderDialog({}, { onSaved, onClose });

    fireEvent.click(screen.getByRole("button", { name: "Change method" }));

    const [variables, callbacks] = mutate.mock.calls[0];
    expect(variables).toEqual({ itemTypeId: 7, data: { submission_method: "FORM_SUBMISSION" } });
    const saved = itemType({ submission_method: "FORM_SUBMISSION", upload_config: null });
    callbacks.onSuccess(saved);
    expect(notify.success).toHaveBeenCalledWith("Submission method changed to form");
    expect(onSaved).toHaveBeenCalledWith(saved);
    expect(onClose).toHaveBeenCalled();
  });

  it("switches a form item type to document upload with a starting layout", () => {
    renderDialog({ submission_method: "FORM_SUBMISSION", upload_config: null });

    expect(
      screen.getByText("The item type starts with one main upload section. Change it on this page after you save."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change method" }));

    expect(mutate.mock.calls[0][0]).toEqual({
      itemTypeId: 7,
      data: {
        submission_method: "DOCUMENT_UPLOAD",
        upload_config: {
          sections: [{ role: "main", label: "Table of Responses", folder: "table_of_responses" }],
        },
      },
    });
  });

  it("does not save when the current method is chosen again", () => {
    renderDialog();

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "New submission method" }));
    fireEvent.click(screen.getByRole("option", { name: "Document upload" }));

    expect(screen.getByRole("button", { name: "Change method" })).toBeDisabled();
  });

  it("shows the API message when the change is refused", () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Change method" }));
    act(() =>
      mutate.mock.calls[0][1].onError({
        isAxiosError: true,
        response: { data: { message: "1 package already contains this item type." } },
      }),
    );

    expect(screen.getByText("1 package already contains this item type.")).toBeInTheDocument();
    expect(notify.error).not.toHaveBeenCalled();
  });

  it("says document upload in the success message when switching to it", () => {
    renderDialog({ submission_method: "FORM_SUBMISSION", upload_config: null });

    fireEvent.click(screen.getByRole("button", { name: "Change method" }));
    mutate.mock.calls[0][1].onSuccess(itemType());

    expect(notify.success).toHaveBeenCalledWith("Submission method changed to document upload");
  });

  it("works without an onSaved callback", () => {
    const onClose = vi.fn();
    render(<ChangeMethodDialog open itemType={itemType()} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "Change method" }));
    mutate.mock.calls[0][1].onSuccess(itemType());

    expect(onClose).toHaveBeenCalled();
  });
});
