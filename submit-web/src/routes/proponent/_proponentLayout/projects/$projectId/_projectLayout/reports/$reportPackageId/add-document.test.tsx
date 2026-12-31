import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Capture the component passed to createFileRoute so we can render it directly.
const routeHolder = vi.hoisted(() => ({
  component: undefined as (() => JSX.Element) | undefined,
  id: undefined as string | undefined,
  paramsFrom: [] as (string | undefined)[],
}));
const mockNavigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  createFileRoute:
    (id: string) => (options: { component: () => JSX.Element }) => {
      routeHolder.component = options.component;
      routeHolder.id = id;
      return { id };
    },
  useNavigate: () => mockNavigate,
  useParams: (options?: { from?: string }) => {
    routeHolder.paramsFrom.push(options?.from);
    return { projectId: "7", reportPackageId: "42" };
  },
  useBlocker: vi.fn(),
  Navigate: () => <div data-testid="navigate-error" />,
  notFound: () => new Error("not found"),
}));
const mockUseSuspenseQuery = vi.fn();
const invalidateQueries = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useSuspenseQuery: (options: unknown) => mockUseSuspenseQuery(options),
  useQuery: (options: { queryKey: string[] }) => options.queryKey[0] === "report-phases" ? { data: { phases: ["Operations"] } } : ({ data: { account_user: { full_name: "Sarah Nguyen" } } }),
  useQueryClient: () => ({ invalidateQueries }),
}));
const updatePackageState = vi.fn();
vi.mock("@/hooks/api/usePackages", () => ({
  getSubmissionPackageQueryOptions: () => ({ key: "package" }),
  useUpdateStateSubmissionPackage: () => ({ mutateAsync: updatePackageState }),
}));
vi.mock("@/hooks/api/useProjects", () => ({
  getAccountProjectQueryOptions: () => ({ key: "project" }),
}));
vi.mock("@/hooks/api/useAccounts", () => ({
  getOrCreateCurrentUser: vi.fn(),
}));
const fileReport = vi.hoisted(() => vi.fn());
vi.mock("@/utils/axiosUtils", () => ({ submitRequest: fileReport }));
vi.mock("@/hooks/useConditions", () => ({ useApprovedReportConditions: () => ({ data: [] }) }));
const saveObject = vi.fn();
vi.mock("@/hooks/api/useObjectStorage", () => ({
  saveObject: (...args: unknown[]) => saveObject(...args),
}));
const createDocumentSubmission = vi.fn();
vi.mock("@/hooks/api/useSubmissions", () => ({
  createDocumentSubmission: (...args: unknown[]) => createDocumentSubmission(...args),
}));
vi.mock("@/components/Shared/Table/utils", () => ({
  getSubmissionFolderName: ({
    projectName,
    sectionName,
  }: {
    projectName: string;
    sectionName: string;
  }) => `${projectName}/${sectionName}`,
}));
const notifySuccess = vi.fn();
const notifyError = vi.fn();
vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: {
    success: (...args: unknown[]) => notifySuccess(...args),
    error: (...args: unknown[]) => notifyError(...args),
  },
}));
// Light page chrome and upload sections.
vi.mock("@/components/Shared/PageGrid", () => ({
  PageGrid: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/Shared/Layouts/ContentBox", () => ({
  ContentBox: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/Shared/Layouts/ContentBox/ContentBoxSkeleton", () => ({
  ContentBoxSkeleton: () => <div />,
}));
vi.mock("@/components/App/Submission/SubmissionTitle", () => ({
  SubmissionTitle: () => <div />,
}));
vi.mock(
  "@/components/App/Projects/ReportDetail/upload/ReportUploadSection",
  () => ({
    ReportUploadSection: ({
      heading,
      onAddFiles,
    }: {
      heading: string;
      onAddFiles: (files: File[]) => void;
    }) => (
      <section aria-label={heading}>
        <button
          onClick={() =>
            onAddFiles([new File(["x"], `${heading}.pdf`, { type: "application/pdf" })])
          }
        >
          add to {heading}
        </button>
      </section>
    ),
  }),
);

const ACCOUNT_PROJECT = {
  id: 7,
  project: {
    name: "Cariboo Gold Project",
    proponent: { name: "Osisko Development Corp." },
    ea_certificate: "E23-01",
  },
};
const REPORT = {
  display_name: "Compliance Self-Report",
  report_type: "Compliance Self-Report",
  phase: "Construction",
};
const REPORT_PACKAGE = { id: 42, items: [{ id: 99 }], project_report: REPORT };
const CONFIGURED_PACKAGE = {
  id: 42,
  project_report: REPORT,
  items: [
    {
      id: 99,
      type: {
        upload_config: {
          sections: [
            { role: "main", label: "Upload Compliance Report", folder: "compliance_reports" },
            { role: "supporting", label: "Upload Appendices", folder: "appendices" },
          ],
        },
      },
    },
  ],
};

const setQueries = (accountProject: unknown, reportPackage: unknown) => {
  mockUseSuspenseQuery.mockImplementation((options: { key: string }) => {
    if (options.key === "project") return { data: accountProject };
    return { data: reportPackage };
  });
};

vi.mock("@/components/App/Projects/ReportDetail/upload/DateReceivedField", async () => {
  const {useFormContext} = await import("react-hook-form");
  const {default: dayjs} = await import("dayjs");
  return {DateReceivedField: () => {
    const {setValue, formState: {errors}} = useFormContext();
    return <><label>Date Received<input type="date" onChange={event =>
      setValue("receivedDate", dayjs(event.target.value))} /></label>
      <span>{String(errors.receivedDate?.message ?? "")}</span></>;
  }};
});

import "./add-document";
import { OtherReportUpload } from "@/components/App/Projects/ReportDetail/upload/OtherReportUpload";
import type { AccountProject } from "@/models/Project";

const Page = () => {
  if (!routeHolder.component) {
    throw new Error("Route component was not captured");
  }
  const Component = routeHolder.component;
  return <Component />;
};

describe("Proponent report add-document page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveObject.mockImplementation(async ({ file }: { file: File }) => `s3/${file.name}`);
    createDocumentSubmission.mockResolvedValue({ id: 1 });
    updatePackageState.mockResolvedValue({});
    setQueries(ACCOUNT_PROJECT, REPORT_PACKAGE);
  });


  it("reads its params from its own route", () => {
    routeHolder.paramsFrom = [];
    render(<Page />);
    expect(routeHolder.id).toBe(
      "/proponent/_proponentLayout/projects/$projectId/_projectLayout/reports/$reportPackageId/add-document",
    );
    expect(routeHolder.paramsFrom).toContain(routeHolder.id);
  });
  it.each([false, true])("files Other with supporting documents (staff=%s)", async (staff) => {
    const user = userEvent.setup();
    render(<OtherReportUpload staff={staff} accountProject={ACCOUNT_PROJECT as AccountProject} uploadedByName="Sarah"
      onClose={mockNavigate} />);
    await user.click(screen.getByRole("button", {name: "Submit to EAO"}));
    expect(screen.getByText("Select a condition.")).toBeVisible();
    expect(fileReport).not.toHaveBeenCalled();
    if (staff) {
      expect(screen.getByText("Please enter the date the EAO received the document.")).toBeVisible();
      await user.type(screen.getByLabelText("Date Received"), "2024-03-01");
    }
    await user.click(screen.getByRole("combobox", {name: /Condition/}));
    await user.click(screen.getByRole("option", {name: "Other"}));
    for (const name of ["Condition", "Condition number", "Report Name", "Phase"]) {
      expect(screen.getByLabelText(name)).toHaveAttribute("aria-required", "true");
      expect(screen.queryByText(name + " *")).toBeNull();
    }
    await user.type(screen.getByRole("textbox", {name: /Condition number/}), "14.3(b)");
    await user.type(screen.getByRole("textbox", {name: /Report Name/}), "Annual report");
    await user.click(screen.getByRole("combobox", {name: /Phase/}));
    await user.click(screen.getByRole("option", {name: "Operations"}));
    await user.click(screen.getByRole("button", {name: "add to Upload Report or Recurring Submission"}));
    await user.click(screen.getByRole("button", {name: "add to Upload Supporting Documents"}));
    let finishUpload!: () => void;
    fileReport.mockReturnValueOnce(new Promise<void>((resolve) => {
      finishUpload = resolve;
    }));
    await user.click(screen.getByRole("button", {name: "Submit to EAO"}));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    finishUpload();
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(true));
    expect(fileReport).toHaveBeenCalledWith(expect.objectContaining({
      url: "/packages/account-projects/7/other-reports", data: expect.objectContaining({
        ...(staff && {received_date: "2024-03-01"}),
        condition_reference: "14.3(b)", report_name: "Annual report", phase: "Operations", frequency: null,
        primary: [expect.objectContaining({name: "Upload Report or Recurring Submission.pdf"})],
        supporting: [expect.objectContaining({name: "Upload Supporting Documents.pdf"})],
      }),
    }));
    expect(mockNavigate).toHaveBeenCalledWith(true);
  });

  it("ends with a 'Submit to EAO' button", () => {
    render(<Page />);

    expect(screen.getByRole("button", { name: "Submit to EAO" })).toBeInTheDocument();
  });

  it("redirects to the error page when the package has no report", () => {
    setQueries(ACCOUNT_PROJECT, { id: 42, items: [] });
    render(<Page />);

    expect(screen.getByTestId("navigate-error")).toBeInTheDocument();
  });

  it("saves the files to the built-in report folders when no upload configuration is saved", async () => {
    const user = userEvent.setup();
    render(<Page />);

    await user.click(screen.getByRole("button", { name: "add to Upload Report" }));
    await user.click(
      screen.getByRole("button", { name: "add to Upload Supporting Documents" }),
    );
    await user.click(screen.getByRole("button", { name: "Submit to EAO" }));

    await waitFor(() => expect(createDocumentSubmission).toHaveBeenCalledTimes(2));
    expect(createDocumentSubmission.mock.calls[0][0]).toBe(99);
    expect(createDocumentSubmission.mock.calls[0][1].value).toBe("reports");
    expect(createDocumentSubmission.mock.calls[1][1].value).toBe(
      "report_supporting_documents",
    );
  });

  it("saves the files to the folders of the item type's upload configuration", async () => {
    const user = userEvent.setup();
    setQueries(ACCOUNT_PROJECT, CONFIGURED_PACKAGE);
    render(<Page />);

    await user.click(screen.getByRole("button", { name: "add to Upload Compliance Report" }));
    await user.click(screen.getByRole("button", { name: "add to Upload Appendices" }));
    await user.click(screen.getByRole("button", { name: "Submit to EAO" }));

    await waitFor(() => expect(createDocumentSubmission).toHaveBeenCalledTimes(2));
    expect(createDocumentSubmission.mock.calls[0][1].value).toBe("compliance_reports");
    expect(createDocumentSubmission.mock.calls[1][1].value).toBe("appendices");
    expect(saveObject.mock.calls[0][0].fileDetails.folder).toBe(
      "caribooGoldProject/compliance_reports",
    );
  });

  it("marks the package submitted and returns to the report after a successful upload", async () => {
    const user = userEvent.setup();
    render(<Page />);

    await user.click(screen.getByRole("button", { name: "add to Upload Report" }));
    await user.click(screen.getByRole("button", { name: "Submit to EAO" }));

    await waitFor(() => expect(updatePackageState).toHaveBeenCalledTimes(1));
    expect(notifySuccess).toHaveBeenCalledWith("Documents submitted successfully", 15000);
    expect(mockNavigate).toHaveBeenCalledWith({
      to: "/proponent/projects/$projectId/reports/$reportPackageId",
      params: { projectId: "7", reportPackageId: "42" },
    });
  });

  it("does not submit the package when an upload fails", async () => {
    const user = userEvent.setup();
    saveObject.mockRejectedValue(new Error("s3 down"));
    render(<Page />);

    await user.click(screen.getByRole("button", { name: "add to Upload Report" }));
    await user.click(screen.getByRole("button", { name: "Submit to EAO" }));

    await waitFor(() => expect(notifyError).toHaveBeenCalledTimes(1));
    expect(updatePackageState).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("returns to the report on Cancel", async () => {
    const user = userEvent.setup();
    render(<Page />);

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(mockNavigate).toHaveBeenCalledWith({
      to: "/proponent/projects/$projectId/reports/$reportPackageId",
      params: { projectId: "7", reportPackageId: "42" },
    });
  });
});
