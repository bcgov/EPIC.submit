import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ImportPackageTypeDialog } from "./ImportPackageTypeDialog";
import { useImportPackageType } from "@/hooks/api/usePackageTypeAdmin";
import { PackageTypeImportResult } from "@/models/PackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { usePackageTypeNoticeStore } from "./packageTypeNoticeStore";

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useImportPackageType: vi.fn(),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const mutate = vi.fn();

const EXPORT = {
  format: "epic-submit.package-type",
  version: 1,
  package_type: { name: "DPD", title: "Detailed Project Description", item_types: [] },
};

const preview = (overrides: Partial<PackageTypeImportResult> = {}): PackageTypeImportResult => ({
  action: "created",
  dry_run: true,
  package_type: {
    id: null,
    name: "DPD",
    title: "Detailed Project Description",
    phase_range: {
      ea_act_name: "EA Act (2018)",
      work_type_name: "Assessment",
      start_phase_name: "DPD Development",
      end_phase_name: "Readiness Decision",
    },
  },
  changes: ["New package type.", "Item types: Table of Responses (required)."],
  item_types: [
    { name: "Table of Responses", action: "created" },
    { name: "Geospatial Information", action: "unchanged" },
  ],
  warnings: [],
  ...overrides,
});

const choose = (content: string, name = "dpd.json") =>
  fireEvent.change(screen.getByLabelText("Export file"), {
    target: { files: [new File([content], name, { type: "application/json" })] },
  });

const renderDialog = (props: Record<string, unknown> = {}) =>
  render(<ImportPackageTypeDialog open onClose={vi.fn()} onImported={vi.fn()} {...props} />);

const lastCall = () => mutate.mock.calls[mutate.mock.calls.length - 1];

describe("ImportPackageTypeDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useImportPackageType).mockReturnValue({ mutate, isPending: false } as never);
  });

  it("checks the chosen file with a dry run and shows what would change", async () => {
    renderDialog();

    choose(JSON.stringify(EXPORT));

    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(lastCall()[0]).toEqual({ data: EXPORT, dryRun: true });
    lastCall()[1].onSuccess(preview());

    expect(await screen.findByTestId("import-preview")).toBeInTheDocument();
    expect(screen.getByText("Detailed Project Description (system name: DPD)")).toBeInTheDocument();
    expect(screen.getByText("EA Act (2018) / Assessment: DPD Development → Readiness Decision")).toBeInTheDocument();
    expect(screen.getByText("A new package type will be created.")).toBeInTheDocument();
    expect(screen.getByText("New item type")).toBeInTheDocument();
    expect(screen.getByText("Unchanged")).toBeInTheDocument();
    expect(screen.getByText("dpd.json")).toBeInTheDocument();
  });

  it("imports after the check and reports the result", async () => {
    const onImported = vi.fn();
    renderDialog({ onImported });
    choose(JSON.stringify(EXPORT));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    lastCall()[1].onSuccess(preview());
    await screen.findByTestId("import-preview");

    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    expect(lastCall()[0]).toEqual({ data: EXPORT, dryRun: false });
    const imported = preview({
      dry_run: false,
      warnings: ["Works already in this phase receive the package on their next phase sync."],
      package_type: { ...preview().package_type, id: 12 },
    });
    lastCall()[1].onSuccess(imported);
    expect(notify.success).not.toHaveBeenCalled();
    expect(usePackageTypeNoticeStore.getState().takeNotice()).toEqual({
      heading: "Package type created.",
      warnings: ["Works already in this phase receive the package on their next phase sync."],
    });
    expect(onImported).toHaveBeenCalledWith(imported);
  });

  it("confirms an import without warnings in a snackbar", async () => {
    renderDialog();
    choose(JSON.stringify(EXPORT));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    lastCall()[1].onSuccess(preview({ action: "updated" }));
    await screen.findByTestId("import-preview");
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    lastCall()[1].onSuccess(preview({ action: "updated", dry_run: false }));

    expect(notify.success).toHaveBeenCalledWith("Package type imported.");
    expect(usePackageTypeNoticeStore.getState().takeNotice()).toBeNull();
  });

  it("warns that changing a shared item type affects other package types", async () => {
    renderDialog();
    choose(JSON.stringify(EXPORT));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    lastCall()[1].onSuccess(
      preview({ item_types: [{ name: "Table of Responses", action: "layout_updated" }] }),
    );

    expect(
      await screen.findByText(
        "This import changes the upload layout or method of 1 item type: Table of Responses. Any other package type in this environment that uses it changes too. This can't be undone.",
      ),
    ).toBeInTheDocument();
  });

  it("lists every shared item type the import changes", async () => {
    renderDialog();
    choose(JSON.stringify(EXPORT));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    lastCall()[1].onSuccess(
      preview({
        item_types: [
          { name: "Table of Responses", action: "layout_updated" },
          { name: "Maps", action: "method_changed" },
          { name: "Geospatial Information", action: "unchanged" },
        ],
      }),
    );

    expect(
      await screen.findByText(/changes the upload layout or method of 2 item types: Table of Responses, Maps\. .*uses them changes too/),
    ).toBeInTheDocument();
  });

  it("does not warn about shared changes when no item type layout or method changes", async () => {
    renderDialog();
    choose(JSON.stringify(EXPORT));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    lastCall()[1].onSuccess(preview());

    await screen.findByTestId("import-preview");
    expect(screen.queryByText(/This import changes the upload layout/)).not.toBeInTheDocument();
  });

  it("shows warnings and does not import a file that changes nothing", async () => {
    renderDialog();
    choose(JSON.stringify(EXPORT));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    lastCall()[1].onSuccess(
      preview({ action: "unchanged", changes: [], warnings: ["'Management Plan' keeps its built-in upload layout."] }),
    );

    expect(await screen.findByText("The package type already matches this file. Nothing will change.")).toBeInTheDocument();
    expect(screen.getByText(/keeps its built-in upload layout/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("explains a file that is not an export without calling the API", async () => {
    renderDialog();

    choose("{not json");

    expect(await screen.findByText("The file is not valid JSON.")).toBeInTheDocument();
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("shows why the check failed in this environment", async () => {
    renderDialog();
    choose(JSON.stringify(EXPORT));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));

    lastCall()[1].onError({
      isAxiosError: true,
      response: { data: { message: "Phase not found for EA Act: 'EA Act (2018)'" } },
    });

    expect(await screen.findByText(/Phase not found for EA Act/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("does nothing before a file is chosen and can be cancelled", () => {
    const onClose = vi.fn();
    renderDialog({ onClose });

    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
  });
});
