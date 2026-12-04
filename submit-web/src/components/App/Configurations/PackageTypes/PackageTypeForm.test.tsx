import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { PackageTypeForm } from "./PackageTypeForm";
import {
  useCreatePackageType,
  useGetAdminPackageType,
  useGetAdminPackageTypes,
  useGetPackageTypeLookups,
  useUpdatePackageType,
} from "@/hooks/api/usePackageTypeAdmin";
import {
  AdminItemType,
  PackageTypeAdminDetail,
  PackageTypeLookups,
  PackageTypeSummary,
} from "@/models/PackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { downloadExport } from "./packageTypeTransferUtils";

// These tests drive many MUI selects, which is slow on a busy machine.
vi.setConfig({ testTimeout: 30000 });

const navigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
}));

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useCreatePackageType: vi.fn(),
  useGetAdminPackageType: vi.fn(),
  useGetAdminPackageTypes: vi.fn(),
  useGetPackageTypeLookups: vi.fn(),
  useUpdatePackageType: vi.fn(),
  useCreateItemType: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
  useExportPackageType: vi.fn(() => ({ mutate: exportMutate, isPending: false })),
  useUpdateItemType: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
}));

const phaseMutate = vi.fn();
const exportMutate = vi.fn();

vi.mock("./packageTypeTransferUtils", () => ({ downloadExport: vi.fn() }));

vi.mock("@/hooks/api/usePhaseAdmin", () => ({
  useUpdatePhaseSubmit: () => ({ mutate: phaseMutate, isPending: false }),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const createMutate = vi.fn();
const updateMutate = vi.fn();

const itemType = (id: number, name: string, overrides: Partial<AdminItemType> = {}): AdminItemType => ({
  id,
  name,
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: null,
  package_types: [],
  used_folders: [],
  ...overrides,
});

const DPD_ITEM = itemType(10, "Detailed Project Description");
const GEO_ITEM = itemType(11, "Geospatial Information");
const CHECKLIST_ITEM = itemType(12, "Readiness Decision Proponent Checklist");

const phase = (id: number, label: string, sortOrder: number, enableSubmit = true) => ({
  id,
  name: label,
  display_name: null,
  label,
  sort_order: sortOrder,
  enable_submit: enableSubmit,
  work_count: 2,
  package_type_count: 1,
});

const lookups: PackageTypeLookups = {
  approval_types: ["A", "B", "C"],
  item_types: [DPD_ITEM, GEO_ITEM, CHECKLIST_ITEM],
  ea_acts: [
    {
      name: "EA Act (2018)",
      work_types: [
        {
          name: "Assessment",
          phases: [phase(1, "DPD Development", 1), phase(2, "Readiness Decision", 2)],
        },
      ],
    },
  ],
};

const detail = (overrides: Partial<PackageTypeAdminDetail> = {}): PackageTypeAdminDetail => ({
  id: 5,
  name: "DPD",
  title: "Detailed Project Description",
  ea_act_name: "EA Act (2018)",
  work_type_name: "Assessment",
  phase_name: "DPD Development",
  end_phase_name: "Readiness Decision",
  start_phase_id: 1,
  end_phase_id: 2,
  start_phase_enable_submit: true,
  end_phase_enable_submit: true,
  phase_label: "Readiness Decision",
  approval_type: "B",
  versioning_enabled: false,
  mandatory: true,
  success_message: "Thanks {{contact_email}}",
  package_count: 0,
  item_type_count: 2,
  locked: false,
  item_types: [
    { ...DPD_ITEM, is_required: true, sort_order: 1, in_use: false },
    { ...GEO_ITEM, is_required: false, sort_order: 2, in_use: false },
  ],
  ...overrides,
});

const setup = ({
  detailData,
  existing = [],
}: { detailData?: PackageTypeAdminDetail; existing?: PackageTypeSummary[] } = {}) => {
  vi.mocked(useGetPackageTypeLookups).mockReturnValue({ data: lookups, isPending: false } as never);
  vi.mocked(useGetAdminPackageType).mockReturnValue({
    data: detailData,
    isPending: false,
    isError: false,
  } as never);
  vi.mocked(useGetAdminPackageTypes).mockReturnValue({ data: existing } as never);
  vi.mocked(useCreatePackageType).mockReturnValue({ mutate: createMutate, isPending: false } as never);
  vi.mocked(useUpdatePackageType).mockReturnValue({ mutate: updateMutate, isPending: false } as never);
};

const choose = (name: string, option: string | RegExp) => {
  fireEvent.mouseDown(screen.getByRole("combobox", { name }));
  fireEvent.click(screen.getByRole("option", { name: option }));
};

const submit = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));

describe("PackageTypeForm: create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setup();
  });

  it("shows what is missing and does not submit an empty form", async () => {
    render(<PackageTypeForm />);

    submit("Create package type");

    expect(await screen.findByText("Name is required.")).toBeInTheDocument();
    expect(screen.getByText("Title is required.")).toBeInTheDocument();
    expect(screen.getByText("Select an EA Act.")).toBeInTheDocument();
    expect(screen.getByText("Add at least one item type.")).toBeInTheDocument();
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("narrows the phase choices as the selection is made", () => {
    render(<PackageTypeForm />);

    expect(screen.getByRole("combobox", { name: "Work type" })).toHaveAttribute("aria-disabled", "true");
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    choose("Start phase", "Readiness Decision");
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "End phase" }));

    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["Same as the start phase", "Readiness Decision"]);
  });

  it("creates a package type from the entered values", async () => {
    render(<PackageTypeForm />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " DPD " } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Detailed Project Description" } });
    fireEvent.change(screen.getByLabelText("Phase label"), { target: { value: "Readiness Decision" } });
    choose("Approval type", /^Type B: verify, then acknowledge/);
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    choose("Start phase", "DPD Development");
    choose("End phase", "Readiness Decision");
    choose("Add an existing item type", "Detailed Project Description (Document upload)");
    choose("Add an existing item type", "Geospatial Information (Document upload)");
    fireEvent.click(within(screen.getByRole("group", { name: "Geospatial Information" })).getByRole("switch"));
    fireEvent.click(screen.getByRole("switch", { name: "Versioning enabled" }));
    submit("Create package type");

    await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
    const [variables, callbacks] = createMutate.mock.calls[0];
    expect(variables).toEqual({
      data: {
        package_type_name: "DPD",
        package_type_title: "Detailed Project Description",
        ea_act_name: "EA Act (2018)",
        work_type_name: "Assessment",
        phase_name: "DPD Development",
        end_phase_name: "Readiness Decision",
        phase_label: "Readiness Decision",
        mandatory: false,
        approval_type: "B",
        versioning_enabled: false,
        success_message: null,
        item_types: [
          { id: 10, is_required: true },
          { id: 11, is_required: false },
        ],
      },
    });

    callbacks.onSuccess({ id: 9 });
    expect(notify.success).toHaveBeenCalledWith("Package type created");
    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types" });
  });

  it("shows the API message when creating fails", async () => {
    render(<PackageTypeForm />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "DPD" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Title" } });
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    choose("Start phase", "DPD Development");
    choose("Add an existing item type", "Detailed Project Description (Document upload)");
    submit("Create package type");

    await waitFor(() => expect(createMutate).toHaveBeenCalled());
    createMutate.mock.calls[0][1].onError(new Error("x"));

    expect(notify.error).toHaveBeenCalledWith("Failed to create the package type");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("refuses to overwrite a package type with the same name and phase range", async () => {
    setup({ existing: [detail() as unknown as PackageTypeSummary] });
    render(<PackageTypeForm />);

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "DPD" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Another title" } });
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    choose("Start phase", "DPD Development");
    choose("End phase", "Readiness Decision");
    choose("Add an existing item type", "Detailed Project Description (Document upload)");
    submit("Create package type");

    expect(await screen.findByText(/already exists\. Edit it instead/)).toBeInTheDocument();
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("lets an item type be added, reordered and removed", () => {
    render(<PackageTypeForm />);

    choose("Add an existing item type", "Detailed Project Description (Document upload)");
    choose("Add an existing item type", "Geospatial Information (Document upload)");
    fireEvent.click(screen.getByRole("button", { name: "Move Geospatial Information up" }));

    const names = screen
      .getAllByRole("group")
      .map((group) => group.getAttribute("aria-label"))
      .filter((name) => name === "Geospatial Information" || name === "Detailed Project Description");
    expect(names).toEqual(["Geospatial Information", "Detailed Project Description"]);

    fireEvent.click(screen.getByRole("button", { name: "Remove Geospatial Information" }));
    expect(screen.queryByRole("group", { name: "Geospatial Information" })).not.toBeInTheDocument();
  });

  it("goes back to the list on cancel", () => {
    render(<PackageTypeForm />);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types" });
  });
});

describe("PackageTypeForm: edit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("loads the package type into the form with the name locked", () => {
    setup({ detailData: detail() });

    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByLabelText("Name")).toHaveValue("DPD");
    expect(screen.getByLabelText("Name")).toBeDisabled();
    expect(screen.getByLabelText("Title")).toHaveValue("Detailed Project Description");
    expect(screen.getByLabelText("Success message")).toHaveValue("Thanks {{contact_email}}");
    expect(screen.getByRole("group", { name: "Detailed Project Description" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Geospatial Information" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("saves every editable field when nothing is locked", async () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    submit("Save changes");

    await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
    const [variables, callbacks] = updateMutate.mock.calls[0];
    expect(variables).toEqual({
      packageTypeId: 5,
      data: {
        package_type_title: "Renamed",
        phase_label: "Readiness Decision",
        mandatory: true,
        success_message: "Thanks {{contact_email}}",
        item_types: [
          { item_type_id: 10, is_required: true },
          { item_type_id: 11, is_required: false },
        ],
        approval_type: "B",
        versioning_enabled: false,
        ea_act_name: "EA Act (2018)",
        work_type_name: "Assessment",
        phase_name: "DPD Development",
        end_phase_name: "Readiness Decision",
      },
    });

    callbacks.onSuccess({ ...detail(), warnings: [] });
    expect(notify.success).toHaveBeenCalledWith("Package type saved");
    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types" });
  });

  it("marks built-in layout item types and opens their layout read-only", () => {
    const plan = itemType(20, "Management Plan", { built_in_layout: true });
    setup({
      detailData: detail({ item_types: [{ ...plan, is_required: true, sort_order: 1, in_use: false }] }),
    });
    render(<PackageTypeForm packageTypeId={5} />);

    const group = within(screen.getByRole("group", { name: "Management Plan" }));
    expect(group.getByText("Built-in layout")).toBeInTheDocument();
    expect(group.queryByRole("button", { name: "Configure upload" })).not.toBeInTheDocument();

    fireEvent.click(group.getByRole("button", { name: "View upload layout" }));

    expect(screen.getByText(/coded in the application/)).toBeInTheDocument();
  });
  it("exports the saved configuration as a file", () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    fireEvent.click(screen.getByRole("button", { name: "Export JSON" }));

    const [variables, callbacks] = exportMutate.mock.calls[0];
    expect(variables).toEqual({ packageTypeId: 5 });
    const file = { format: "epic-submit.package-type", version: 1, package_type: { name: "DPD" } };
    callbacks.onSuccess(file);
    expect(downloadExport).toHaveBeenCalledWith(file);
  });

  it("reports a failed export", () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    fireEvent.click(screen.getByRole("button", { name: "Export JSON" }));
    exportMutate.mock.calls[0][1].onError(new Error("network"));

    expect(notify.error).toHaveBeenCalledWith("Failed to export the package type");
  });

  it("locks the item types of Management Plan and IEM except their order", () => {
    setup({ detailData: detail({ name: "IEM", item_types_fixed: true }) });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByText(/cannot be\s+added, removed or made optional/)).toBeInTheDocument();
    const group = within(screen.getByRole("group", { name: "Detailed Project Description" }));
    expect(group.getByRole("button", { name: "Remove Detailed Project Description" })).toBeDisabled();
    expect(group.getByRole("switch")).toBeDisabled();
    expect(screen.getByRole("button", { name: "New item type" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Geospatial Information up" })).toBeEnabled();
  });

  it("allows a method change only for item types that no package contains", () => {
    setup({
      detailData: detail({
        item_types: [
          { ...DPD_ITEM, item_count: 3, is_required: true, sort_order: 1, in_use: true },
          { ...GEO_ITEM, item_count: 0, is_required: false, sort_order: 2, in_use: false },
        ],
      }),
    });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(
      screen.getByRole("button", { name: "Change submission method of Detailed Project Description" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Change submission method of Geospatial Information" }));

    expect(screen.getByText("Submission method: Geospatial Information")).toBeInTheDocument();
  });

  it("does not allow a method change for built-in item types", () => {
    const plan = itemType(20, "Management Plan", { built_in_layout: true, item_count: 0 });
    setup({ detailData: detail({ item_types: [{ ...plan, is_required: true, sort_order: 1, in_use: false }] }) });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByRole("button", { name: "Change submission method of Management Plan" })).toBeDisabled();
  });

  it("does not mark item types that have a saved upload layout", () => {
    const configured = { ...DPD_ITEM, upload_config: { sections: [{ role: "main" as const, label: "DPD" }] } };
    setup({ detailData: detail({ item_types: [{ ...configured, is_required: true, sort_order: 1, in_use: false }] }) });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.queryByText("Custom layout")).not.toBeInTheDocument();
  });

  it("does not offer an export before the package type is saved", () => {
    setup();
    render(<PackageTypeForm />);

    expect(screen.queryByRole("button", { name: "Export JSON" })).not.toBeInTheDocument();
  });

  it("shows warnings returned by the API", async () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    submit("Save changes");
    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    updateMutate.mock.calls[0][1].onSuccess({
      ...detail(),
      warnings: ["Existing packages keep the items they were created with."],
    });

    expect(notify.warning).toHaveBeenCalledWith(
      "Package type saved. Existing packages keep the items they were created with.",
      10000,
    );
  });

  it("shows the API message when saving fails", async () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    submit("Save changes");
    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    updateMutate.mock.calls[0][1].onError(new Error("x"));

    expect(notify.error).toHaveBeenCalledWith("Failed to save the package type");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("fixes the settings that existing packages depend on", async () => {
    setup({
      detailData: detail({
        locked: true,
        package_count: 3,
        item_types: [
          { ...DPD_ITEM, is_required: true, sort_order: 1, in_use: true },
          { ...GEO_ITEM, is_required: false, sort_order: 2, in_use: false },
        ],
      }),
    });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByText(/3 package\(s\) already use this package type/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Approval type" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("switch", { name: "Versioning enabled" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "EA Act" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Remove Detailed Project Description" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove Geospatial Information" })).toBeEnabled();

    submit("Save changes");
    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    const { data } = updateMutate.mock.calls[0][0];
    expect(data).not.toHaveProperty("approval_type");
    expect(data).not.toHaveProperty("versioning_enabled");
    expect(data).not.toHaveProperty("phase_name");
    expect(data.mandatory).toBe(true);
  });

  it("does not offer phases for a package type that has none", () => {
    setup({
      detailData: detail({
        ea_act_name: null,
        work_type_name: null,
        phase_name: null,
        end_phase_name: null,
        start_phase_id: null,
        end_phase_id: null,
      }),
    });

    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByText(/not tied to a phase range/)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "EA Act" })).not.toBeInTheDocument();
  });

  it("shows an error when the package type cannot be loaded", () => {
    setup();
    vi.mocked(useGetAdminPackageType).mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
    } as never);

    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByText("The package type could not be loaded.")).toBeInTheDocument();
  });

  it("shows a placeholder while loading", () => {
    setup();
    vi.mocked(useGetPackageTypeLookups).mockReturnValue({ data: undefined, isPending: true } as never);

    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByTestId("package-type-form-loading")).toBeInTheDocument();
  });
});

describe("PackageTypeForm: phases that do not accept submissions", () => {
  const withDisabledEndPhase = () => {
    setup();
    vi.mocked(useGetPackageTypeLookups).mockReturnValue({
      data: {
        ...lookups,
        ea_acts: [
          {
            name: "EA Act (2018)",
            work_types: [
              {
                name: "Assessment",
                phases: [phase(1, "DPD Development", 1), phase(2, "Readiness Decision", 2, false)],
              },
            ],
          },
        ],
      },
      isPending: false,
    } as never);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    withDisabledEndPhase();
  });

  it("warns and offers to enable the phase, explaining the impact before confirming", async () => {
    render(<PackageTypeForm />);

    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    choose("Start phase", "DPD Development");
    choose("End phase", "Readiness Decision");

    expect(screen.getByText(/does not accept submissions/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enable submissions for DPD Development" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enable submissions for Readiness Decision" }));

    expect(await screen.findByText("Enable submissions for Readiness Decision?")).toBeInTheDocument();
    expect(screen.getByText(/2 works currently in this phase/)).toBeInTheDocument();
    expect(screen.getByText(/1 package type configured for this phase/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Enable submissions" }));
    expect(phaseMutate).toHaveBeenCalledTimes(1);
    expect(phaseMutate.mock.calls[0][0]).toEqual({ phaseId: 2, enableSubmit: true });
  });

  it("does not change anything when the confirmation is cancelled", async () => {
    render(<PackageTypeForm />);
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    choose("Start phase", "Readiness Decision");

    fireEvent.click(screen.getByRole("button", { name: "Enable submissions for Readiness Decision" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel", hidden: false }));

    expect(phaseMutate).not.toHaveBeenCalled();
  });
});
