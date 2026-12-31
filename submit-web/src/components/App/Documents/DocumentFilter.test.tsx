import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentFilter, DocumentFilters } from "./DocumentFilter";
import { AccountProject } from "@/models/Project";

const mocks = vi.hoisted(() => ({
  useGetDocumentWorkPhasesByProjectId: vi.fn(),
  useGetNonWorkPackageMapsByProjectId: vi.fn(),
  useGetPackageTypesByProjectId: vi.fn(),
}));

vi.mock("@/hooks/api/useDocumentWorkPhases", () => ({
  useGetDocumentWorkPhasesByProjectId: mocks.useGetDocumentWorkPhasesByProjectId,
}));
vi.mock("@/hooks/api/useNonWorkPackageMaps", () => ({
  useGetNonWorkPackageMapsByProjectId: mocks.useGetNonWorkPackageMapsByProjectId,
}));
vi.mock("@/hooks/api/usePackageTypes", () => ({
  useGetPackageTypesByProjectId: mocks.useGetPackageTypesByProjectId,
}));
vi.mock("@/store/accountStore", () => ({
  useAccount: () => ({ userType: "STAFF" }),
}));

const emptyFilters: DocumentFilters = {
  name: "",
  workPhase: [],
  submissionType: [],
  status: [],
  submittedOnStart: "",
  submittedOnEnd: "",
};

const project = { id: 1, project_id: 12 } as AccountProject;

const renderFilter = (filters: DocumentFilters = emptyFilters) =>
  render(
    <DocumentFilter
      filters={filters}
      setFilters={vi.fn()}
      selectedProject={project}
      projectSelected
    />,
  );

const openWorkPhaseSelect = () =>
  fireEvent.mouseDown(screen.getAllByRole("combobox")[0]);

describe("DocumentFilter Work/Phase options", () => {
  beforeEach(() => {
    mocks.useGetDocumentWorkPhasesByProjectId.mockReturnValue({
      data: [
        { work_id: 7, work_title: "EA Work", phase: "Early" },
        { work_id: 7, work_title: "EA Work", phase: "Late" },
      ],
    });
    mocks.useGetNonWorkPackageMapsByProjectId.mockReturnValue({
      data: [
        {
          id: 1,
          code: "MANAGEMENT_PLAN",
          work_label: "Management Plan & Related Documents",
          phase_label: "Post Decision",
          sort_order: 1,
        },
      ],
    });
    mocks.useGetPackageTypesByProjectId.mockReturnValue({ data: [] });
  });

  it("requests the work phases of the selected project", () => {
    renderFilter();

    expect(mocks.useGetDocumentWorkPhasesByProjectId).toHaveBeenCalledWith({
      projectId: 12,
      enabled: true,
    });
  });

  it("lists each submitted-for phase with the 'Submitted for' format", () => {
    renderFilter();
    openWorkPhaseSelect();

    const listbox = within(screen.getByRole("listbox"));
    expect(
      listbox.getByText("EA Work - Submitted for - Early"),
    ).toBeInTheDocument();
    expect(
      listbox.getByText("EA Work - Submitted for - Late"),
    ).toBeInTheDocument();
    expect(
      listbox.getByText(
        "Management Plan & Related Documents - Submitted for - Post Decision",
      ),
    ).toBeInTheDocument();
  });

  it("shows the formatted label on the chip of a selected option", () => {
    renderFilter({ ...emptyFilters, workPhase: ["work_phase:7:Late"] });

    expect(screen.getByText("EA Work - Submitted for - Late")).toBeInTheDocument();
  });
});
