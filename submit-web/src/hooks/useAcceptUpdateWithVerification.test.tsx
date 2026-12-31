import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReactElement } from "react";
import { renderHook } from "@testing-library/react";
import { SubmissionPackage } from "@/models/Package";
import { useAcceptUpdateWithVerification } from "./useAcceptUpdateWithVerification";

vi.mock("@/components/App/Submission/Modals/AcceptUpdateModal", () => ({
  default: () => null,
}));

// canGis comes from usePackagePermissions (gis_extended_edit, or gis_default on an assigned work)
const mockHasRole = vi.fn();
const mockUsePackagePermissions = vi.fn();
vi.mock("@/hooks/usePackagePermissions", () => ({
  usePackagePermissions: (...args: unknown[]) => mockUsePackagePermissions(...args),
}));

const changedDocument = (id: number, name: string) => ({
  id,
  type: "DOCUMENT",
  status: "SUBMITTED",
  is_updated: true,
  minor_version: 1,
  submitted_document: { name, is_virus_rejected: false },
});

const buildPackage = ({ withWork = true, changed = true } = {}) =>
  ({
    account_project_work: withWork ? { id: 1 } : undefined,
    items: changed
      ? [
          {
            type: { name: "Engagement Plan" },
            submissions: [
              changedDocument(5, "plan.pdf"),
              changedDocument(6, "appendix.pdf"),
            ],
          },
          {
            type: { name: "Geospatial Information" },
            submissions: [changedDocument(7, "site.zip")],
          },
        ]
      : [],
  }) as unknown as SubmissionPackage;

type ModalProps = {
  documents: { submissionId: number }[];
  geospatialDocuments: { submissionId: number }[];
  onConfirm: (verifyDocuments: boolean) => void;
  onCancel: () => void;
};

describe("useAcceptUpdateWithVerification", () => {
  const acceptUpdate = vi.fn();
  const openModal = vi.fn();
  const closeModal = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockHasRole.mockReturnValue(true);
    mockUsePackagePermissions.mockImplementation(() => ({ canGis: mockHasRole() }));
  });

  const setup = (submissionPackage: SubmissionPackage) =>
    renderHook(() =>
      useAcceptUpdateWithVerification({
        submissionPackage,
        acceptUpdate,
        openModal,
        closeModal,
      }),
    ).result.current;

  const modalProps = () =>
    (openModal.mock.calls[0][0] as ReactElement<ModalProps>).props;

  const ids = (documents: { submissionId: number }[]) =>
    documents.map((document) => document.submissionId);

  it("accepts right away on packages outside the EA workflow", () => {
    setup(buildPackage({ withWork: false }))(20);

    expect(openModal).not.toHaveBeenCalled();
    expect(acceptUpdate).toHaveBeenCalledWith(20);
  });

  it("opens the modal with every changed document for GIS staff", () => {
    setup(buildPackage())(20);

    expect(acceptUpdate).not.toHaveBeenCalled();
    expect(ids(modalProps().documents)).toEqual([5, 6, 7]);
    expect(modalProps().geospatialDocuments).toEqual([]);
  });

  it("lists geospatial files separately for staff without the GIS role", () => {
    mockHasRole.mockReturnValue(false);

    setup(buildPackage())(20);

    expect(ids(modalProps().documents)).toEqual([5, 6]);
    expect(ids(modalProps().geospatialDocuments)).toEqual([7]);
  });

  it("checks GIS permission against the package being accepted", () => {
    const submissionPackage = buildPackage();

    setup(submissionPackage)(20);

    expect(mockUsePackagePermissions).toHaveBeenCalledWith(submissionPackage);
  });

  it("opens the modal even when no document needs verifying", () => {
    setup(buildPackage({ changed: false }))(20);

    expect(modalProps().documents).toEqual([]);
  });

  it("verifies the listed documents when confirmed with the box checked", () => {
    mockHasRole.mockReturnValue(false);
    setup(buildPackage())(20);

    modalProps().onConfirm(true);

    expect(acceptUpdate).toHaveBeenCalledWith(20, {
      verifyDocuments: true,
      successMessage: "Update accepted and 2 documents verified",
    });
  });

  it("uses the singular when one document is verified", () => {
    const submissionPackage = buildPackage();
    submissionPackage.items = [submissionPackage.items[0]];
    submissionPackage.items[0].submissions = [
      submissionPackage.items[0].submissions[0],
    ];
    setup(submissionPackage)(20);

    modalProps().onConfirm(true);

    expect(acceptUpdate).toHaveBeenCalledWith(20, {
      verifyDocuments: true,
      successMessage: "Update accepted and 1 document verified",
    });
  });

  it("accepts without verifying when the box is unchecked", () => {
    setup(buildPackage())(20);

    modalProps().onConfirm(false);

    expect(acceptUpdate).toHaveBeenCalledWith(20, {
      verifyDocuments: false,
      successMessage: "Update accepted",
    });
  });

  it("closes without accepting on Cancel", () => {
    setup(buildPackage())(20);

    modalProps().onCancel();

    expect(closeModal).toHaveBeenCalled();
    expect(acceptUpdate).not.toHaveBeenCalled();
  });
});
