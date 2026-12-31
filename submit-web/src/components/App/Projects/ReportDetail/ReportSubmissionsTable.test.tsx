import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SubmissionPackage } from "@/models/Package";
import { ReportSubmissionsTable } from "./ReportSubmissionsTable";
import { OtherReportsDetail } from "./OtherReportsDetail";
import { BCDesignTokens } from "epic.theme";
import { renderWithTheme, resolvedColor } from "@/test/themeUtils";

vi.mock("@/components/Shared/Table/utils", () => ({
  getObjectFromS3: vi.fn(),
}));

// Grant the edit permission so the staff Verify button renders.
vi.mock("@/store/accountStore", () => ({
  useAccount: () => ({ roles: ["eao_edit"] }),
}));

// Capture what the Verify modal is opened with.
const setOpenSpy = vi.fn();
vi.mock("@/components/Shared/Modals/modalStore", () => ({
  useModal: () => ({ setOpen: setOpenSpy, setClose: vi.fn() }),
}));

// The verify hook is exercised in its own test; here we only assert wiring.
const verifySpy = vi.fn().mockResolvedValue(undefined);
vi.mock("@/hooks/useReportDocumentVerify", () => ({
  useReportDocumentVerify: () => ({ verify: verifySpy, isVerifying: false }),
}));

const makeDocSubmission = (
  id: number,
  name: string,
  createdDate: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id,
  item_id: 1,
  version: "1",
  minor_version: 1,
  major_version: 1,
  type: "DOCUMENT",
  submitted_document: {
    id,
    name,
    url: `s3/${name}`,
    folder: "reports",
    is_virus_rejected: false,
  },
  created_date: createdDate,
  submitted_by: "Jane Doe",
  status: "SUBMITTED",
  is_updated: false,
  sort_order: 0,
  ...overrides,
});

const makePackage = (
  submissions: Record<string, unknown>[],
  reportType = "Monitoring/Technical Report",
  phase = "Construction",
): SubmissionPackage =>
  ({
    id: 1,
    name: "Report",
    status: [],
    type_id: 1,
    type: { id: 1, name: "Report", versioning_enabled: false, mandatory: false },
    project_report: { report_type: reportType, phase },
    items: submissions.length
      ? [{ id: 1, type: { id: 1, name: "Upload Files/Documents" }, submissions }]
      : [],
    account_project_id: 1,
    update_requests: [],
    all_update_requests: [],
  }) as unknown as SubmissionPackage;

describe("ReportSubmissionsTable", () => {
  beforeEach(() => {
    setOpenSpy.mockClear();
    verifySpy.mockClear();
  });

  it("shows the empty-state row when there are no submissions", () => {
    render(<ReportSubmissionsTable reportPackage={makePackage([])} />);
    expect(
      screen.getByText("No documents have been submitted yet."),
    ).toBeInTheDocument();
  });

  it("renders one row per document, newest first", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "older.pdf", "2026-01-01T00:00:00Z"),
      makeDocSubmission(2, "newer.pdf", "2026-06-01T00:00:00Z"),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} />);

    const links = screen.getAllByText(/\.pdf$/);
    expect(links.map((l) => l.textContent)).toEqual(["newer.pdf", "older.pdf"]);
  });

  it("exposes the full document name for screen readers and renders a status badge", () => {
    const fullName = "a-very-long-report-file-name.pdf";
    const pkg = makePackage([
      makeDocSubmission(1, fullName, "2026-06-01T00:00:00Z"),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} />);

    const link = screen.getByText(fullName);
    expect(link).toHaveAttribute("aria-label", fullName);
    expect(screen.getByText("Submitted")).toBeInTheDocument();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
  });

  it("renders the status badge for the staff audience", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "report.pdf", "2026-06-01T00:00:00Z"),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(screen.getByText("report.pdf")).toBeInTheDocument();
    expect(screen.getByText("Submitted")).toBeInTheDocument();
  });

  it("adds an Actions column with a Verify button for an unverified staff document", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "report.pdf", "2026-06-01T00:00:00Z"),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(screen.getByText("Actions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /verify/i })).toBeInTheDocument();
  });

  it("has no Actions column for the proponent audience", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "report.pdf", "2026-06-01T00:00:00Z"),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="proponent" />);

    expect(screen.queryByText("Actions")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /verify/i }),
    ).not.toBeInTheDocument();
  });

  it("hides the Verify button for an already-verified staff document", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "report.pdf", "2026-06-01T00:00:00Z", {
        status: "VERIFIED",
      }),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /verify/i }),
    ).not.toBeInTheDocument();
  });

  it("hides the Verify button for an EAO-uploaded staff document", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "report.pdf", "2026-06-01T00:00:00Z", {
        is_eao_uploaded: true,
      }),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(
      screen.queryByRole("button", { name: /verify/i }),
    ).not.toBeInTheDocument();
  });

  it("shows an 'Uploaded by EAO' badge for an EAO-uploaded document (proponent)", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "received_by_email.pdf", "2026-06-01T00:00:00Z", {
        status: "SUBMITTED",
        is_eao_uploaded: true,
      }),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="proponent" />);

    expect(screen.getByText("Uploaded by EAO")).toBeInTheDocument();
    expect(screen.queryByText("Submitted")).not.toBeInTheDocument();
  });

  it("shows an 'Uploaded by EAO' badge for an EAO-uploaded document (staff)", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "received_by_email.pdf", "2026-06-01T00:00:00Z", {
        status: "SUBMITTED",
        is_eao_uploaded: true,
      }),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(screen.getByText("Uploaded by EAO")).toBeInTheDocument();
  });

  it("shows the date received as Date Submitted for an EAO-uploaded document", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "received_by_email.pdf", "2026-11-05T01:00:00Z", {
        is_eao_uploaded: true,
        received_date: "2026-10-09",
        submitted_by: "Jordan Lee",
      }),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(screen.getByText("2026-10-09")).toBeInTheDocument();
    expect(screen.getByText("Jordan Lee")).toBeInTheDocument();
    expect(screen.getByText("Uploaded by EAO")).toBeInTheDocument();
  });

  it("shows EAO as Submitted By on the Regulated Party page", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "received_by_email.pdf", "2026-11-05T01:00:00Z", {
        is_eao_uploaded: true,
        received_date: "2026-10-09",
        submitted_by: "EAO",
      }),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="proponent" />);

    expect(screen.getByText("EAO")).toBeInTheDocument();
    expect(screen.getByText("2026-10-09")).toBeInTheDocument();
    expect(screen.getByText("Uploaded by EAO")).toBeInTheDocument();
  });

  it("sorts a document received earlier below newer ones", () => {
    const pkg = makePackage([
      makeDocSubmission(1, "received_earlier.pdf", "2026-11-05T01:00:00Z", {
        is_eao_uploaded: true,
        received_date: "2026-01-05",
      }),
      makeDocSubmission(2, "newer.pdf", "2026-06-01T12:00:00Z"),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    const links = screen.getAllByText(/\.pdf$/);
    expect(links.map((l) => l.textContent)).toEqual([
      "newer.pdf",
      "received_earlier.pdf",
    ]);
  });

  it("shows no action button for an EAO-uploaded acknowledgeable-looking main report", () => {
    const pkg = makePackage(
      [
        makeDocSubmission(1, "CSR.pdf", "2026-06-01T00:00:00Z", {
          is_eao_uploaded: true,
          status: "VERIFIED",
        }),
      ],
      "Compliance Self-Report",
    );
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(
      screen.queryByRole("button", { name: /acknowledge|verify/i }),
    ).not.toBeInTheDocument();
  });

  it("opens the Verify modal when the Verify button is clicked", async () => {
    const user = userEvent.setup();
    const pkg = makePackage([
      makeDocSubmission(1, "report.pdf", "2026-06-01T00:00:00Z"),
    ]);
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    await user.click(screen.getByRole("button", { name: /verify/i }));
    expect(setOpenSpy).toHaveBeenCalledTimes(1);
  });

  it("still shows the empty-state row for the staff audience when there are no documents", () => {
    render(
      <ReportSubmissionsTable reportPackage={makePackage([])} audience="staff" />,
    );
    expect(
      screen.getByText("No documents have been submitted yet."),
    ).toBeInTheDocument();
  });

  it("does not show Acknowledge for a verified report, including a Compliance Self-Report", () => {
    const pkg = makePackage(
      [
        makeDocSubmission(1, "report.pdf", "2026-06-01T00:00:00Z", {
          status: "VERIFIED",
        }),
      ],
      "Monitoring/Technical Report",
    );
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(
      screen.queryByRole("button", { name: /acknowledge/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the Acknowledged status with no action button for an acknowledged document", () => {
    const pkg = makePackage(
      [
        makeDocSubmission(1, "CSR_2026.pdf", "2026-06-01T00:00:00Z", {
          status: "ACKNOWLEDGED",
        }),
      ],
      "Compliance Self-Report",
    );
    render(<ReportSubmissionsTable reportPackage={pkg} audience="staff" />);

    expect(screen.getByText("Acknowledged")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /acknowledge/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^verify$/i }),
    ).not.toBeInTheDocument();
  });
});

describe("ReportSubmissionsTable link color", () => {
  it("renders the document name in link blue under the app theme", () => {
    renderWithTheme(
      <ReportSubmissionsTable
        reportPackage={makePackage([
          makeDocSubmission(1, "Report.pdf", "2026-01-01T00:00:00Z"),
        ])}
      />,
    );
    // Without the fix, theme body1 forces near-black (typographyColorSecondary).
    expect(resolvedColor(screen.getByText("Report.pdf"))).toBe(
      BCDesignTokens.typographyColorLink,
    );
  });
});

it.each([true, false])("keeps identically named filings separate (staff=%s)", (staff) => {
  const date = "2026-11-18";
  const pkg = makePackage([
    makeDocSubmission(1, "first.pdf", date, { report_group_id: 1 }),
    makeDocSubmission(2, "second.pdf", date, { report_group_id: 2 }),
  ]);
  pkg.report_groups = [2, 1].map((id) => ({
    id, condition_reference: "14.3(b)", report_name: "Annual report",
    phase: "Construction", submitted_on: date, frequency: null,
  }));
  render(<OtherReportsDetail reportPackage={pkg} staff={staff} />);
  const [latest, previous] = screen.getAllByRole("table");
  expect(screen.getByRole("columnheader", { name: "Cond #" })).toBeVisible();
  expect(Array.from(latest.querySelectorAll("col"), col => col.style.width)).toEqual(
    staff ? ["88px", "auto", "15%", "10%", "15%", "15%"] : ["88px", "auto", "20%", "10%", "15%"],
  );
  expect(previous.querySelector("colgroup")).toEqual(latest.querySelector("colgroup"));
  expect(previous.querySelector("thead")).toBeNull();
  expect(latest).toHaveTextContent("second.pdf");
  expect(latest).not.toHaveTextContent("first.pdf");
  expect(previous).toHaveTextContent("first.pdf");
  expect(screen.queryAllByRole("button", { name: /^verify$/i })).toHaveLength(staff ? 2 : 0);
});

it.each([true, false])("keeps the headings for empty Other Reports (staff=%s)", (staff) => {
  render(<OtherReportsDetail staff={staff} />);
  expect(screen.getAllByRole("columnheader")).toHaveLength(staff ? 6 : 5);
  expect(screen.getByRole("cell", {name:"No documents have been submitted yet."})).toHaveAttribute("colspan", staff ? "6" : "5");
});
