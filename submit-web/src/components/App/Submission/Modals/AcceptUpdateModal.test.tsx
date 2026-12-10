import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AcceptUpdateModal from "./AcceptUpdateModal";
import { UnverifiedChange } from "@/utils/unverifiedChanges";

vi.mock("@/components/Shared/Modals/modalStore", () => ({
  useModal: () => ({ setClose: vi.fn(), isLoading: false }),
}));

const documents: UnverifiedChange[] = [
  {
    submissionId: 1,
    sectionName: "Engagement Plan",
    fileName: "plan.pdf",
    badge: "NEW_DOCUMENT",
    isGeospatial: false,
  },
  {
    submissionId: 2,
    sectionName: "Project Description",
    fileName: "description.pdf",
    badge: "NEW_VERSION",
    isGeospatial: false,
  },
];

const geospatialDocuments: UnverifiedChange[] = [
  {
    submissionId: 3,
    sectionName: "Geospatial Information",
    fileName: "site.zip",
    badge: "NEW_VERSION",
    isGeospatial: true,
  },
];

describe("AcceptUpdateModal", () => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderModal = (
    docs: UnverifiedChange[] = documents,
    geospatial: UnverifiedChange[] = [],
  ) =>
    render(
      <AcceptUpdateModal
        documents={docs}
        geospatialDocuments={geospatial}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

  it("shows the title, body and buttons", () => {
    renderModal();

    expect(
      screen.getByRole("heading", { name: "Accept Update" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Accepting closes this update request."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Accept Update" }),
    ).toBeInTheDocument();
  });

  it("checks the verify box by default and counts the documents", () => {
    renderModal();

    expect(
      screen.getByRole("checkbox", {
        name: "Mark these 2 documents as verified",
      }),
    ).toBeChecked();
  });

  it("uses the singular for one document", () => {
    renderModal([documents[0]]);

    expect(
      screen.getByRole("checkbox", { name: "Mark this document as verified" }),
    ).toBeChecked();
  });

  it("lists each document with its section, file name and badge", () => {
    renderModal();

    expect(screen.getByText("Engagement Plan")).toBeInTheDocument();
    expect(screen.getByText("plan.pdf")).toBeInTheDocument();
    expect(screen.getByText("New Document")).toBeInTheDocument();
    expect(screen.getByText("Project Description")).toBeInTheDocument();
    expect(screen.getByText("description.pdf")).toBeInTheDocument();
    expect(screen.getByText("New Version")).toBeInTheDocument();
  });

  it("shows only the body and buttons when nothing needs verifying", () => {
    renderModal([]);

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("verifies the documents when confirmed with the box checked", async () => {
    renderModal();

    await userEvent.click(screen.getByRole("button", { name: "Accept Update" }));

    expect(onConfirm).toHaveBeenCalledWith(true);
  });

  it("accepts without verifying when the box is unchecked", async () => {
    renderModal();

    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Accept Update" }));

    expect(onConfirm).toHaveBeenCalledWith(false);
  });

  it("accepts without verifying when nothing needs verifying", async () => {
    renderModal([]);

    await userEvent.click(screen.getByRole("button", { name: "Accept Update" }));

    expect(onConfirm).toHaveBeenCalledWith(false);
  });

  it("closes with no change on Cancel", async () => {
    renderModal();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("lists geospatial files the staff member cannot verify separately", () => {
    renderModal(documents, geospatialDocuments);

    expect(
      screen.getByText(
        "Geospatial files must be verified by a member of the GIS team",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Geospatial files" }),
    ).toHaveTextContent("site.zip");
    expect(
      screen.getByRole("list", { name: "Documents to verify" }),
    ).not.toHaveTextContent("site.zip");
    expect(
      screen.getByRole("checkbox", {
        name: "Mark these 2 documents as verified",
      }),
    ).toBeInTheDocument();
  });

  it("shows the geospatial list without a checkbox when only those remain", () => {
    renderModal([], geospatialDocuments);

    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Geospatial files" }),
    ).toHaveTextContent("site.zip");
  });
});
