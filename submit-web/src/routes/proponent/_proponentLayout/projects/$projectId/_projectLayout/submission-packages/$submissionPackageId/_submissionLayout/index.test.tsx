import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { PACKAGE_STATUS, SubmissionPackage } from "@/models/Package";
import { SUBMISSION_STATUS, SUBMISSION_TYPE } from "@/models/Submission";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  submissionPackage: undefined as unknown,
  isItemReady: vi.fn(() => true),
  unaddressedSections: vi.fn(() => [] as unknown[]),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({}),
  Navigate: () => null,
  useNavigate: () => vi.fn(),
  useParams: () => ({ projectId: "1", submissionPackageId: "10" }),
}));

vi.mock("@/hooks/api/useProjects", () => ({
  useGetAccountProject: () => ({
    data: { id: 1, project: { name: "Project", proponent: { name: "P" } } },
  }),
}));

vi.mock("@/hooks/api/usePackages", () => ({
  useGetSubmissionPackage: () => ({
    data: mocks.submissionPackage,
    isFetching: false,
  }),
  useGetPackageVersionsByOriginalPackageId: () => ({ data: [] }),
  useUpdateStateSubmissionPackage: () => ({
    mutate: mocks.mutate,
    isPending: false,
  }),
  useWithdrawPackage: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/hooks/api/useGeo", () => ({
  useGetGeoUploads: () => ({ data: [] }),
}));

vi.mock("@/hooks/api/useUpdateRequests", () => ({
  useSaveProponentNote: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/hooks/useDocumentChangeTracking", () => ({
  useDocumentChangeTracking: () => ({}),
}));

vi.mock("@/hooks/useManagementPlanName", () => ({
  useManagementPlanName: () => "Package",
}));

vi.mock("@/hooks/useSubmissionBannerState", () => ({
  useSubmissionBannerState: () => ({
    showSubmissionConfirmation: false,
    showApprovalBanner: false,
    showNotApprovedBanner: false,
    showRevisionRequiredBanner: false,
    contactEmail: "",
  }),
}));

vi.mock("@/hooks/useWithdrawAvailability", () => ({
  useWithdrawAvailability: () => ({ isWithdrawDisabled: true }),
}));

vi.mock(
  "@/components/App/Submission/EnforceableBanner/useEnforceableBanner",
  () => ({
    useEnforceableBanner: () => ({ bannerType: null, hasBanner: false }),
  }),
);

vi.mock("@/components/App/Submission/utils", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/components/App/Submission/utils")
  >()),
  isSubmissionItemReadyToSubmit: mocks.isItemReady,
}));

vi.mock("@/utils/updateRequestHelpers", () => ({
  getUnaddressedUpdateRequestSections: mocks.unaddressedSections,
}));

vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const passThrough = ({ children }: { children?: ReactNode }) => <>{children}</>;
const nothing = () => null;
vi.mock("@/components/Shared/PermissionGate", () => ({ default: passThrough }));
vi.mock("@/components/Shared/Layouts/ContentBox", () => ({
  ContentBox: passThrough,
}));
vi.mock("@/components/Shared/PageGrid", () => ({ PageGrid: passThrough }));
vi.mock("@/components/Shared/Overlays/SubmitLoaderBackdrop", () => ({
  SubmitLoaderBackdrop: nothing,
}));
vi.mock("@/components/App/Submission/ItemsTable", () => ({ default: nothing }));
vi.mock("@/components/App/Submission/InfoBox", () => ({ InfoBox: nothing }));
vi.mock("@/components/App/Submission/SubmissionTitle", () => ({
  SubmissionTitle: nothing,
}));
vi.mock("@/components/App/PackageStatusChip/PackageStatusChipStack", () => ({
  PackageStatusChipStack: nothing,
}));
vi.mock("@/components/App/SubmissionItem/ProponentUpdateRequestPanel", () => ({
  ProponentUpdateRequestPanel: nothing,
}));
vi.mock("@/components/App/Submission/EnforceableBanner/EnforceableBanner", () => ({
  EnforceableBanner: nothing,
}));

const { default: SubmissionPage } = await import("./index");

const documentSubmission = (status: string) => ({
  id: 100,
  type: SUBMISSION_TYPE.DOCUMENT,
  status,
  submitted_document_id: 5,
});

const makePackage = (
  overrides: Partial<SubmissionPackage> & {
    type?: Partial<SubmissionPackage["type"]>;
  } = {},
): SubmissionPackage =>
  ({
    id: 10,
    name: "DPD",
    status: [],
    type_id: 2,
    account_project_id: 1,
    account_project_work: { id: 1 },
    update_requests: [],
    all_update_requests: [],
    version: { original_package_id: 10 },
    items: [
      {
        id: 1,
        type_id: 1,
        type: { name: "Detailed Project Description" },
        submissions: [documentSubmission(SUBMISSION_STATUS.PENDING)],
      },
    ],
    ...overrides,
    type: {
      id: 2,
      name: "DPD",
      title: "Detailed Project Description",
      mandatory: true,
      versioning_enabled: true,
      ...overrides.type,
    },
  }) as unknown as SubmissionPackage;

const clickSubmit = () =>
  userEvent.click(screen.getByRole("button", { name: "Submit to EAO" }));

const officialModal = () => screen.queryByText(/^Submit your official /);

describe("proponent submission page: official submission confirmation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isItemReady.mockReturnValue(true);
    mocks.unaddressedSections.mockReturnValue([]);
    mocks.submissionPackage = makePackage();
  });

  it("opens the official modal instead of submitting a main package", async () => {
    render(<SubmissionPage />);
    await clickSubmit();

    expect(
      screen.getByText("Submit your official Detailed Project Description"),
    ).toBeInTheDocument();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("submits once after Submit Official Package", async () => {
    render(<SubmissionPage />);
    await clickSubmit();
    await userEvent.click(
      screen.getByRole("button", { name: "Submit Official Package" }),
    );

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).toHaveBeenCalledWith({
      packageId: 10,
      data: { status: PACKAGE_STATUS.SUBMITTED.value },
    });
    expect(
      screen.queryByText("Submit your official Detailed Project Description"),
    ).not.toBeInTheDocument();
  });

  it("submits nothing on Cancel and reopens on next click", async () => {
    render(<SubmissionPage />);
    await clickSubmit();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(
      screen.queryByText("Submit your official Detailed Project Description"),
    ).not.toBeInTheDocument();

    await clickSubmit();
    expect(
      screen.getByText("Submit your official Detailed Project Description"),
    ).toBeInTheDocument();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("does not open the modal when a section is not ready", async () => {
    mocks.isItemReady.mockReturnValue(false);
    render(<SubmissionPage />);
    await clickSubmit();

    expect(officialModal()).toBeNull();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("opens the modal on a resubmission before acknowledgement", async () => {
    mocks.submissionPackage = makePackage({
      submitted_on: "2026-12-01T00:00:00Z",
      status: [PACKAGE_STATUS.SUBMITTED.value],
    });
    render(<SubmissionPage />);
    await clickSubmit();

    expect(
      screen.getByText("Submit your official Detailed Project Description"),
    ).toBeInTheDocument();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("falls back to the type name when the type has no title", async () => {
    mocks.submissionPackage = makePackage({ type: { title: undefined } });
    render(<SubmissionPage />);
    await clickSubmit();

    expect(screen.getByText("Submit your official DPD")).toBeInTheDocument();
  });

  it("submits Additional Information directly", async () => {
    mocks.submissionPackage = makePackage({
      type: {
        name: "Additional Information" as SubmissionPackage["type"]["name"],
        title: "Additional Information",
        mandatory: false,
      },
    });
    render(<SubmissionPage />);
    await clickSubmit();

    expect(officialModal()).toBeNull();
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it("shows the official modal after the unaddressed-sections modal", async () => {
    mocks.unaddressedSections.mockReturnValue([
      { itemTypeId: 1, itemTypeName: "Detailed Project Description" },
    ]);
    render(<SubmissionPage />);
    await clickSubmit();

    const unaddressed = screen.getByRole("dialog");
    expect(
      within(unaddressed).getByText("Unaddressed Update Requests"),
    ).toBeInTheDocument();
    await userEvent.click(
      within(unaddressed).getByRole("button", { name: "Submit to EAO" }),
    );

    expect(officialModal()).toBeNull();
    expect(
      await screen.findByText(
        "Submit your official Detailed Project Description",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Unaddressed Update Requests"),
    ).not.toBeInTheDocument();
    expect(mocks.mutate).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("button", { name: "Submit Official Package" }),
    );
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it.each([
    { label: "main package", mandatory: true },
    { label: "non-main package", mandatory: false },
  ])(
    "submits nothing when the unaddressed-sections modal is cancelled ($label)",
    async ({ mandatory }) => {
      mocks.submissionPackage = makePackage({ type: { mandatory } });
      mocks.unaddressedSections.mockReturnValue([
        { itemTypeId: 1, itemTypeName: "Detailed Project Description" },
      ]);
      render(<SubmissionPage />);
      await clickSubmit();

      await userEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Cancel",
        }),
      );

      await waitFor(() =>
        expect(
          screen.queryByText("Unaddressed Update Requests"),
        ).not.toBeInTheDocument(),
      );
      expect(officialModal()).toBeNull();
      expect(mocks.mutate).not.toHaveBeenCalled();
    },
  );
});
