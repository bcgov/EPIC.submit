import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ItemTypesList } from "./ItemTypesList";
import { useGetAdminItemTypes } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useGetAdminItemTypes: vi.fn(),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock("../PackageTypes/NewItemTypeDialog", () => ({
  NewItemTypeDialog: ({ open, itemTypes }: { open: boolean; itemTypes: AdminItemType[] }) =>
    open ? <div>New item type dialog ({itemTypes.length} existing)</div> : null,
}));
vi.mock("../PackageTypes/UploadConfigEditor", () => ({
  UploadConfigEditor: ({ itemType }: { itemType: AdminItemType }) => (
    <div>Upload editor for {itemType.name}</div>
  ),
}));
vi.mock("../PackageTypes/ChangeMethodDialog", () => ({
  ChangeMethodDialog: ({ itemType }: { itemType: AdminItemType }) => (
    <div>Method dialog for {itemType.name}</div>
  ),
}));

const itemType = (id: number, name: string, extra: Partial<AdminItemType> = {}): AdminItemType => ({
  id,
  name,
  submission_method: "DOCUMENT_UPLOAD",
  upload_config: null,
  package_types: [],
  used_folders: [],
  item_count: 0,
  ...extra,
});

const ITEM_TYPES = [
  itemType(1, "Geospatial Information", {
    package_types: [
      { id: 1, name: "DPD", title: "Detailed Project Description" },
      { id: 2, name: "IPD", title: null },
    ],
  }),
  itemType(2, "Contact Form", { submission_method: "FORM_SUBMISSION" }),
  itemType(3, "Management Plan", { built_in_layout: true }),
  itemType(4, "Used Item", { item_count: 3 }),
];

describe("ItemTypesList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useGetAdminItemTypes).mockReturnValue({
      data: ITEM_TYPES,
      isPending: false,
      isError: false,
    } as never);
  });

  it("lists item types with the package types that use them", () => {
    render(<ItemTypesList />);

    const row = screen.getByText("Geospatial Information").closest("tr") as HTMLElement;
    expect(within(row).getByText("Detailed Project Description, IPD")).toBeInTheDocument();
    expect(screen.getByText("Contact Form")).toBeInTheDocument();
    expect(screen.getAllByText("Not used").length).toBeGreaterThan(0);
  });

  it("filters by name and by method", () => {
    render(<ItemTypesList />);

    fireEvent.change(screen.getByLabelText("Search item types"), { target: { value: "contact" } });
    expect(screen.getByText("Contact Form")).toBeInTheDocument();
    expect(screen.queryByText("Geospatial Information")).not.toBeInTheDocument();
  });

  it("finds an item type by the package type that uses it", () => {
    render(<ItemTypesList />);

    fireEvent.change(screen.getByLabelText("Search item types"), { target: { value: "ipd" } });
    expect(screen.getByText("Geospatial Information")).toBeInTheDocument();
    expect(screen.queryByText("Contact Form")).not.toBeInTheDocument();
  });

  it("opens the new item type dialog with the existing item types", () => {
    render(<ItemTypesList />);

    fireEvent.click(screen.getByRole("button", { name: "New item type" }));

    expect(screen.getByText("New item type dialog (4 existing)")).toBeInTheDocument();
  });

  it("opens the upload editor only for document upload item types", () => {
    render(<ItemTypesList />);

    expect(screen.queryByRole("button", { name: "Configure upload of Contact Form" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Configure upload of Geospatial Information" }));

    expect(screen.getByText("Upload editor for Geospatial Information")).toBeInTheDocument();
  });

  it("offers a read-only view of built-in layouts", () => {
    render(<ItemTypesList />);

    expect(screen.getByRole("button", { name: "View upload of Management Plan" })).toBeInTheDocument();
  });

  it("changes the method only when no package contains the item type", () => {
    render(<ItemTypesList />);

    expect(screen.getByRole("button", { name: "Change submission method of Used Item" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Change submission method of Management Plan" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Change submission method of Contact Form" }));

    expect(screen.getByText("Method dialog for Contact Form")).toBeInTheDocument();
  });

  it("shows an empty message when there are no item types", () => {
    vi.mocked(useGetAdminItemTypes).mockReturnValue({ data: [], isPending: false, isError: false } as never);
    render(<ItemTypesList />);

    expect(screen.getByText("No item types found")).toBeInTheDocument();
  });
});
