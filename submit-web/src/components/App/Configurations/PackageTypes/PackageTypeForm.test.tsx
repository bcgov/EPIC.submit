import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within, act } from "@testing-library/react";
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
import { openModal } from "@/components/Shared/Modals/modalStore";
import { downloadExport } from "./packageTypeTransferUtils";
import { usePackageTypeNoticeStore } from "./packageTypeNoticeStore";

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
  useExportPackageType: vi.fn(() => ({ mutate: exportMutate, isPending: false })),
}));

const exportMutate = vi.fn();

vi.mock("./packageTypeTransferUtils", () => ({ downloadExport: vi.fn() }));

vi.mock("@/components/Shared/Modals/modalStore", () => ({ openModal: vi.fn() }));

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

const packagePhase = (id: number, name: string, isStart: boolean, isEnd: boolean) => ({
  id,
  name,
  sort_order: id,
  enable_submit: true,
  is_start: isStart,
  is_end: isEnd,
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
          phases: [phase(1, "DPD Development", 1), phase(2, "Readiness Decision", 2), phase(3, "Later", 3)],
        },
        {
          name: "Amendment",
          phases: [phase(9, "Amendment Review", 1)],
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
  phases: [packagePhase(1, "DPD Development", true, false), packagePhase(2, "Readiness Decision", false, true)],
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

const tick = (phaseName: string) => fireEvent.click(screen.getByRole("checkbox", { name: phaseName }));

const submit = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));

describe("PackageTypeForm: create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setup();
  });

  it("shows what is missing and does not submit an empty form", async () => {
    render(<PackageTypeForm />);

    submit("Create package type");

    expect(await screen.findByText("System name is required.")).toBeInTheDocument();
    expect(screen.getByText("Title is required.")).toBeInTheDocument();
    expect(screen.getByText("Select an EA Act.")).toBeInTheDocument();
    expect(screen.getByText("Add at least one item type.")).toBeInTheDocument();
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("lists the phases of the chosen work type and marks the start and the end", () => {
    render(<PackageTypeForm />);

    expect(screen.getByRole("combobox", { name: "Work type" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Select a work type to see its phases.")).toBeInTheDocument();
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");

    expect(screen.getAllByRole("checkbox").map((box) => box.getAttribute("aria-label") ?? box.closest("label")?.textContent))
      .toEqual(["DPD Development", "Readiness Decision", "Later"]);
    expect(screen.getByRole("checkbox", { name: "Later" })).not.toBeChecked();
    expect(screen.queryByText("Start phase:", { exact: false })).not.toBeInTheDocument();

    tick("Later");
    expect(screen.getByText("Start and end")).toBeInTheDocument();

    tick("DPD Development");
    expect(screen.getByText("Start")).toBeInTheDocument();
    expect(screen.getByText("End")).toBeInTheDocument();
    expect(screen.queryByText("Start and end")).not.toBeInTheDocument();
  });

  it("marks the phases between the start and the end as middle phases", () => {
    render(<PackageTypeForm />);
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");

    tick("Later");
    tick("DPD Development");
    tick("Readiness Decision");

    const group = within(screen.getByRole("group", { name: "Phases" }));
    expect(group.getByText("Start")).toBeInTheDocument();
    expect(group.getByText("Middle")).toBeInTheDocument();
    expect(group.getByText("End")).toBeInTheDocument();
    expect(group.getByText(/Start phase:/)).toHaveTextContent("Start phase: DPD Development. End phase: Later.");
  });

  it("clears the phases when the work type changes", () => {
    render(<PackageTypeForm />);
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    tick("DPD Development");

    choose("Work type", "Amendment");

    expect(screen.queryByRole("checkbox", { name: "DPD Development" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Amendment Review" })).not.toBeChecked();

    choose("Work type", "Assessment");

    expect(screen.getByRole("checkbox", { name: "DPD Development" })).not.toBeChecked();
  });

  it("asks for at least one phase", async () => {
    render(<PackageTypeForm />);

    submit("Create package type");

    expect(await screen.findByText("Select at least one phase.")).toBeInTheDocument();
  });
  it("creates a package type from the entered values", async () => {
    render(<PackageTypeForm />);

    fireEvent.change(screen.getByLabelText("System name"), { target: { value: " DPD " } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Detailed Project Description" } });
    fireEvent.change(screen.getByLabelText("Phase label (optional)"), { target: { value: "Readiness Decision" } });
    choose("Approval type", /^Type B: verify, then acknowledge/);
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    tick("DPD Development");
    tick("Readiness Decision");
    choose("Add an item type", "Detailed Project Description (Document upload)");
    choose("Add an item type", "Geospatial Information (Document upload)");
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
        phase_names: ["DPD Development", "Readiness Decision"],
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
    fireEvent.change(screen.getByLabelText("System name"), { target: { value: "DPD" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Title" } });
    choose("Approval type", /^Type B: verify, then acknowledge/);
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    tick("DPD Development");
    choose("Add an item type", "Detailed Project Description (Document upload)");
    submit("Create package type");

    await waitFor(() => expect(createMutate).toHaveBeenCalled());
    act(() => createMutate.mock.calls[0][1].onError(new Error("x")));

    expect(await screen.findByText("Failed to create the package type")).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("refuses to overwrite a package type with the same name and phases", async () => {
    setup({ existing: [detail() as unknown as PackageTypeSummary] });
    render(<PackageTypeForm />);

    fireEvent.change(screen.getByLabelText("System name"), { target: { value: "DPD" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Another title" } });
    choose("Approval type", /^Type B: verify, then acknowledge/);
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    tick("DPD Development");
    tick("Readiness Decision");
    choose("Add an item type", "Detailed Project Description (Document upload)");
    submit("Create package type");

    expect(await screen.findByText(/already exists\. Edit it instead/)).toBeInTheDocument();
    expect(createMutate).not.toHaveBeenCalled();
  });

  it("lets an item type be added, reordered and removed", () => {
    render(<PackageTypeForm />);

    choose("Add an item type", "Detailed Project Description (Document upload)");
    choose("Add an item type", "Geospatial Information (Document upload)");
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

    expect(screen.getByLabelText("System name")).toHaveValue("DPD");
    expect(screen.getByLabelText("System name")).toBeDisabled();
    expect(screen.getByLabelText("Title")).toHaveValue("Detailed Project Description");
    expect(screen.getByLabelText("Success message (optional)")).toHaveValue("Thanks {{contact_email}}");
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
        phase_names: ["DPD Development", "Readiness Decision"],
      },
    });

    callbacks.onSuccess({ ...detail(), warnings: [] });
    expect(notify.success).toHaveBeenCalledWith("Package type saved");
    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types" });
  });

  it("marks built-in layout item types", () => {
    const plan = itemType(20, "Management Plan", { built_in_layout: true });
    setup({
      detailData: detail({ item_types: [{ ...plan, is_required: true, sort_order: 1, in_use: false }] }),
    });
    render(<PackageTypeForm packageTypeId={5} />);

    const group = within(screen.getByRole("group", { name: "Management Plan" }));
    expect(group.getByText("Built-in layout")).toBeInTheDocument();
  });

  it("exports the saved configuration as a file", () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    fireEvent.click(screen.getByRole("button", { name: "Export configuration" }));

    const [variables, callbacks] = exportMutate.mock.calls[0];
    expect(variables).toEqual({ packageTypeId: 5 });
    const file = { format: "epic-submit.package-type", version: 1, package_type: { name: "DPD" } };
    callbacks.onSuccess(file);
    expect(downloadExport).toHaveBeenCalledWith(file);
    expect(notify.success).toHaveBeenCalledWith("Configuration file downloaded");
  });

  it("reports a failed export", () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    fireEvent.click(screen.getByRole("button", { name: "Export configuration" }));
    act(() => exportMutate.mock.calls[0][1].onError(new Error("network")));

    expect(screen.getByText("Failed to export the package type")).toBeInTheDocument();
    expect(notify.error).not.toHaveBeenCalled();
  });

  it("locks the item types of Management Plan and IEM except their order", () => {
    setup({ detailData: detail({ name: "IEM", item_types_fixed: true }) });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByText(/cannot be\s+added, removed or made optional/)).toBeInTheDocument();
    const group = within(screen.getByRole("group", { name: "Detailed Project Description" }));
    expect(group.getByRole("button", { name: "Remove Detailed Project Description" })).toBeDisabled();
    expect(group.getByRole("switch")).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Add an item type" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Move Geospatial Information up" })).toBeEnabled();
  });

  it("only assigns item types: no creating, method change or upload configuration here", () => {
    setup({
      detailData: detail({
        item_types: [{ ...GEO_ITEM, is_required: false, sort_order: 1, in_use: false }],
      }),
    });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.queryByRole("button", { name: "New item type" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Change submission method/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /upload/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Item Types tab/)).toBeInTheDocument();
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

    expect(screen.queryByRole("button", { name: "Export configuration" })).not.toBeInTheDocument();
  });

  it("keeps the warnings on the edit page instead of leaving", async () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    submit("Save changes");
    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    act(() =>
      updateMutate.mock.calls[0][1].onSuccess({
        ...detail(),
        warnings: ["Existing packages keep the items they were created with."],
      }),
    );

    const alert = screen.getByText("Package type saved.").closest("[role=alert]") as HTMLElement;
    expect(alert).toHaveTextContent("Existing packages keep the items they were created with.");
    expect(notify.warning).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    fireEvent.click(within(alert).getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Package type saved.")).not.toBeInTheDocument();
  });

  it("shows the API message when saving fails", async () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    submit("Save changes");
    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    act(() => updateMutate.mock.calls[0][1].onError(new Error("x")));

    expect(screen.getByText("Failed to save the package type")).toBeInTheDocument();
    expect(notify.error).not.toHaveBeenCalled();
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

    expect(
      screen.getByText(
        "3 packages use this package type. You can't change its approval type, versioning or phases, or remove item types those packages contain.",
      ),
    ).toBeInTheDocument();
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
    expect(data).not.toHaveProperty("phase_names");
    expect(data.mandatory).toBe(true);
  });

  it("does not offer phases for a package type that has none", () => {
    setup({
      detailData: detail({
        ea_act_name: null,
        work_type_name: null,
        phases: [],
      }),
    });

    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByText(/not tied to any phases/)).toBeInTheDocument();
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

  it("warns that submissions are off for the chosen phase, without enable buttons", () => {
    render(<PackageTypeForm />);

    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    tick("DPD Development");
    tick("Readiness Decision");

    expect(
      screen.getByText(
        "Submissions are off for Readiness Decision, so proponents won't see this package type there yet. Turn them on in the Phases tab once the package type is ready.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Enable submissions/ })).not.toBeInTheDocument();
  });

  it("names both phases when the start and end phase are off", () => {
    vi.mocked(useGetPackageTypeLookups).mockReturnValue({
      data: {
        ...lookups,
        ea_acts: [
          {
            name: "EA Act (2018)",
            work_types: [
              {
                name: "Assessment",
                phases: [phase(1, "DPD Development", 1, false), phase(2, "Readiness Decision", 2, false)],
              },
            ],
          },
        ],
      },
      isPending: false,
    } as never);
    render(<PackageTypeForm />);

    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    tick("DPD Development");
    tick("Readiness Decision");

    expect(screen.getByText(/Submissions are off for DPD Development and Readiness Decision, so/)).toBeInTheDocument();
  });
});

describe("PackageTypeForm: approval type and versioning", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const fillRequired = () => {
    fireEvent.change(screen.getByLabelText("System name"), { target: { value: "DPD" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Title" } });
    choose("EA Act", "EA Act (2018)");
    choose("Work type", "Assessment");
    tick("DPD Development");
    choose("Add an item type", "Detailed Project Description (Document upload)");
  };
  const BLOCKED =
    "Choose an approval type, or turn off versioning. Staff can't verify documents in a versioned package with no approval type.";

  it("blocks no approval type while versioning is on, and clears the message when versioning is turned off", async () => {
    setup();
    render(<PackageTypeForm />);
    fillRequired();
    fireEvent.click(screen.getByRole("button", { name: "Create package type" }));

    expect(await screen.findByText(BLOCKED)).toBeInTheDocument();
    expect(createMutate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("switch", { name: "Versioning enabled" }));
    await waitFor(() => expect(screen.queryByText(BLOCKED)).not.toBeInTheDocument());
  });

  it("does not apply the rule to a locked package type", async () => {
    setup({ detailData: detail({ locked: true, package_count: 2, approval_type: null, versioning_enabled: true }) });
    render(<PackageTypeForm packageTypeId={5} />);

    submit("Save changes");

    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    expect(screen.queryByText(BLOCKED)).not.toBeInTheDocument();
  });

  it("does not apply the rule to a package type without a phase range", async () => {
    setup({
      detailData: detail({
        approval_type: null,
        versioning_enabled: true,
        ea_act_name: null,
        work_type_name: null,
        phases: [],
      }),
    });
    render(<PackageTypeForm packageTypeId={5} />);

    submit("Save changes");

    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    expect(screen.queryByText(BLOCKED)).not.toBeInTheDocument();
  });
});

describe("PackageTypeForm: wording and layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("describes the Type A approval option", () => {
    setup();
    render(<PackageTypeForm />);

    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Approval type" }));

    expect(screen.getByText("Type A: verify and acknowledge optional")).toBeInTheDocument();
    expect(screen.getByText("Staff verify each document. Acknowledging receipt is optional.")).toBeInTheDocument();
  });

  it("describes each input by the helper text under its label", () => {
    setup();
    render(<PackageTypeForm />);

    const helper = screen.getByText(/Shown to proponents and holders, for example in New Submission/);
    expect(screen.getByLabelText("Title")).toHaveAttribute("aria-describedby", helper.id);
  });

  it("adds the error to the description of an invalid input", async () => {
    setup();
    render(<PackageTypeForm />);

    submit("Create package type");

    const error = await screen.findByText("Title is required.");
    expect(screen.getByLabelText("Title").getAttribute("aria-describedby")).toContain(error.id);
  });

  it("uses singular wording when one package uses the package type", () => {
    setup({ detailData: detail({ locked: true, package_count: 1 }) });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByText(/^1 package uses this package type\./)).toBeInTheDocument();
  });

  it("gives each switch its own helper and an On or Off state", () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    const versioning = screen.getByRole("switch", { name: "Versioning enabled" });
    expect(versioning).toHaveAccessibleDescription(/Lets proponents withdraw a submission/);
    expect(screen.getByRole("switch", { name: "Created automatically (mandatory)" })).toHaveAccessibleDescription(
      /creates one package of this type for each onboarded work/,
    );
    expect(screen.queryByText(/A mandatory package is created for a work/)).not.toBeInTheDocument();
    expect(screen.getAllByText("On").length + screen.getAllByText("Off").length).toBeGreaterThanOrEqual(2);
  });

  it("goes back without asking when nothing has changed", () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(openModal).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types" });
  });

  it("asks before discarding changes", () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(navigate).not.toHaveBeenCalled();
    const modal = vi.mocked(openModal).mock.calls[0][0] as React.ReactElement<Record<string, string>>;
    expect(modal.props.title).toBe("Leave without saving?");
    expect(modal.props.description).toBe("Your changes to this package type will be lost.");
    expect(modal.props.confirmText).toBe("Leave without saving");
    expect(modal.props.cancelText).toBe("Keep editing");
    (modal.props.onConfirm as unknown as () => void)();
    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/package-types" });
  });
});

describe("PackageTypeForm: warnings from an import", () => {
  it("shows the import warnings at the top of the edit page once", () => {
    vi.clearAllMocks();
    setup({ detailData: detail() });
    usePackageTypeNoticeStore
      .getState()
      .setNotice({ heading: "Package type imported.", warnings: ["First warning.", "Second warning."] });

    render(<PackageTypeForm packageTypeId={5} />);

    const alert = screen.getByText("Package type imported.").closest("[role=alert]") as HTMLElement;
    expect(alert).toHaveTextContent("First warning.");
    expect(alert).toHaveTextContent("Second warning.");
    expect(usePackageTypeNoticeStore.getState().notice).toBeNull();
  });
});

describe("PackageTypeForm: round 2", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("offers None as a real approval option shown as its label", () => {
    setup({ detailData: detail({ approval_type: null }) });
    render(<PackageTypeForm packageTypeId={5} />);

    const select = screen.getByRole("combobox", { name: "Approval type" });
    expect(select).toHaveTextContent("None");
    expect(select).toHaveAccessibleDescription(
      "How staff review documents in this package type. Can't be changed once packages exist.",
    );
    expect(screen.queryByRole("button", { name: /Clear Approval type/ })).not.toBeInTheDocument();

    fireEvent.mouseDown(select);
    expect(screen.getByRole("option", { name: "None" })).toBeInTheDocument();
  });

  it("saves None as no approval type", async () => {
    setup({ detailData: detail({ approval_type: "B" }) });
    render(<PackageTypeForm packageTypeId={5} />);

    // The fixture has versioning off, so None is allowed.
    choose("Approval type", "None");
    submit("Save changes");

    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    expect(updateMutate.mock.calls[0][0].data.approval_type).toBeNull();
  });

  it("shows the saved phases ticked, with the start and the end marked", () => {
    setup({
      detailData: detail({
        phases: [
          packagePhase(1, "DPD Development", true, false),
          packagePhase(3, "Later", false, true),
        ],
      }),
    });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByRole("checkbox", { name: "DPD Development" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Later" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Readiness Decision" })).not.toBeChecked();
    expect(screen.getByText("Start")).toBeInTheDocument();
    expect(screen.getByText("End")).toBeInTheDocument();
  });

  it("saves an added middle phase", async () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    tick("Later");
    submit("Save changes");

    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    expect(updateMutate.mock.calls[0][0].data.phase_names).toEqual(["DPD Development", "Readiness Decision", "Later"]);
  });
  it("moves focus to the saved-with-warnings notice", async () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    submit("Save changes");
    await waitFor(() => expect(updateMutate).toHaveBeenCalled());
    act(() => updateMutate.mock.calls[0][1].onSuccess({ ...detail(), warnings: ["A warning."] }));

    const alert = screen.getByText("Package type saved.").closest("[role=alert]") as HTMLElement;
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it("warns that Required changes reach packages in progress once packages exist", () => {
    setup({ detailData: detail({ locked: true, package_count: 2 }) });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.getByText(/Changes to Required apply straight away, including to packages in progress\./)).toBeInTheDocument();
  });

  it("does not show the Required warning while no package uses the package type", () => {
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    expect(screen.queryByText(/Changes to Required apply straight away/)).not.toBeInTheDocument();
  });

  it("explains in text why an item type in use can't be removed", () => {
    setup({
      detailData: detail({
        locked: true,
        package_count: 1,
        item_types: [
          { ...DPD_ITEM, is_required: true, sort_order: 1, in_use: true },
          { ...GEO_ITEM, is_required: false, sort_order: 2, in_use: false },
        ],
      }),
    });
    render(<PackageTypeForm packageTypeId={5} />);

    const dpd = within(screen.getByRole("group", { name: "Detailed Project Description" }));
    expect(dpd.getByText("Packages already contain this item type, so it can't be removed.")).toBeInTheDocument();
    const geo = within(screen.getByRole("group", { name: "Geospatial Information" }));
    expect(geo.queryByText(/so it can't be removed/)).not.toBeInTheDocument();
  });

  it("shows the item types error under Add an item type", async () => {
    setup();
    render(<PackageTypeForm />);

    submit("Create package type");

    const error = await screen.findByText("Add at least one item type.");
    expect(screen.getByRole("combobox", { name: "Add an item type" })).toHaveAccessibleDescription(
      "Add at least one item type.",
    );
    expect(error).not.toHaveAttribute("role", "alert");
  });
});

describe("PackageTypeForm: preview", () => {
  it("previews the package with the unsaved title and item types", () => {
    vi.clearAllMocks();
    setup({ detailData: detail() });
    render(<PackageTypeForm packageTypeId={5} />);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Unsaved title" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview package" }));

    expect(screen.getByText("Preview: Unsaved title")).toBeInTheDocument();
    const preview = within(screen.getByTestId("preview-content"));
    expect(preview.getByText("Unsaved title")).toBeInTheDocument();
    expect(preview.getByText("Geospatial Information.pdf")).toBeInTheDocument();
    expect(updateMutate).not.toHaveBeenCalled();
  });
});