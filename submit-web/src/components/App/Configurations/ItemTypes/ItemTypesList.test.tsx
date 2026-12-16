import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ItemTypesList } from "./ItemTypesList";
import { useGetAdminItemTypes } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";

vi.mock("@/hooks/api/usePackageTypeAdmin", () => ({
  useGetAdminItemTypes: vi.fn(),
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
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
      { id: 1, name: "IPD", title: "Initial Project Description" },
      { id: 2, name: "IPD", title: "Initial Project Description" },
      { id: 3, name: "IPD", title: "Initial Project Description" },
      { id: 4, name: "RD", title: "Readiness Decision" },
    ],
  }),
  itemType(2, "Contact Form", { submission_method: "FORM_SUBMISSION" }),
  itemType(3, "Management Plan", { built_in_layout: true }),
];

const setData = (data: AdminItemType[], state: Record<string, unknown> = {}) =>
  vi.mocked(useGetAdminItemTypes).mockReturnValue({ data, isPending: false, isError: false, ...state } as never);

describe("ItemTypesList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setData(ITEM_TYPES);
  });

  it("groups repeated package type titles with a count", () => {
    render(<ItemTypesList />);

    const row = screen.getByText("Geospatial Information").closest("tr") as HTMLElement;
    expect(within(row).getByText("Initial Project Description (3), Readiness Decision")).toBeInTheDocument();
    expect(screen.getAllByText("Not used").length).toBe(2);
  });

  it("shows method and built-in badges", () => {
    render(<ItemTypesList />);

    const row = screen.getByText("Management Plan").closest("tr") as HTMLElement;
    expect(within(row).getByText("Document upload")).toBeInTheDocument();
    expect(within(row).getByText("Built-in layout")).toBeInTheDocument();
    expect(within(screen.getByText("Contact Form").closest("tr") as HTMLElement).getByText("Form")).toBeInTheDocument();
  });

  it("filters by name and by a package type that uses the item type", () => {
    render(<ItemTypesList />);

    fireEvent.change(screen.getByLabelText("Search item types"), { target: { value: "readiness" } });
    expect(screen.getByText("Geospatial Information")).toBeInTheDocument();
    expect(screen.queryByText("Contact Form")).not.toBeInTheDocument();
  });

  it("opens the edit page, or the view page for a built-in layout", () => {
    render(<ItemTypesList />);

    fireEvent.click(screen.getByRole("button", { name: "Edit Geospatial Information" }));
    expect(navigate).toHaveBeenLastCalledWith({ to: "/staff/configurations/item-types/1" });

    expect(screen.queryByRole("button", { name: "Edit Management Plan" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View Management Plan" }));
    expect(navigate).toHaveBeenLastCalledWith({ to: "/staff/configurations/item-types/3" });
  });

  it("opens the new item type page", () => {
    render(<ItemTypesList />);

    fireEvent.click(screen.getByRole("button", { name: "New item type" }));

    expect(navigate).toHaveBeenCalledWith({ to: "/staff/configurations/item-types/new" });
  });

  it("explains an empty search", () => {
    render(<ItemTypesList />);

    fireEvent.change(screen.getByLabelText("Search item types"), { target: { value: "zzz" } });

    expect(screen.getByText("No item types match your search or filter.")).toBeInTheDocument();
  });

  it("shows a loading error in the table, not in a snackbar", () => {
    setData([], { isError: true });
    render(<ItemTypesList />);

    expect(screen.getByText("Item types could not be loaded. Refresh the page to try again.")).toBeInTheDocument();
    expect(notify.error).not.toHaveBeenCalled();
  });
});
