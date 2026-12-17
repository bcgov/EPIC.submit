import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { HistoryTable } from "./HistoryTable";
import { ActivityLog } from "@/models/ActivityLog";
import { USER_TYPE } from "@/models/User";

const mockUseAccount = vi.fn();
vi.mock("@/store/accountStore", () => ({
  useAccount: () => mockUseAccount(),
}));

const mockUseGetActivityLog = vi.fn();
vi.mock("@/hooks/api/useActivtyLog", () => ({
  useGetActivityLog: (args: unknown) => mockUseGetActivityLog(args),
}));

const buildLog = (overrides: Partial<ActivityLog>): ActivityLog =>
  ({
    id: 1,
    action: "Not Accepted",
    activity_at: "2026-01-16T10:00:00+00:00",
    decision_date: "2026-01-15T00:00:00",
    entity_version: 1,
    note: "Missing detail",
    ...overrides,
  }) as ActivityLog;

describe("HistoryTable decision entries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the Not Accepted reason to staff", () => {
    mockUseAccount.mockReturnValue({ userType: USER_TYPE.STAFF });
    mockUseGetActivityLog.mockReturnValue({
      data: [buildLog({})],
      isPending: false,
    });

    render(<HistoryTable packageId="1" />);

    expect(screen.getByText("Not Accepted")).toBeInTheDocument();
    expect(
      screen.getByText(/Reason for not accepting the package/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Missing detail/)).toBeInTheDocument();
  });

  it("keeps the Not Approved reason wording for staff", () => {
    mockUseAccount.mockReturnValue({ userType: USER_TYPE.STAFF });
    mockUseGetActivityLog.mockReturnValue({
      data: [buildLog({ action: "Not Approved" })],
      isPending: false,
    });

    render(<HistoryTable packageId="1" />);

    expect(
      screen.getByText(/Reason for not approving the package/),
    ).toBeInTheDocument();
  });

  it("hides the reason from the Regulated Party but shows the entry", () => {
    mockUseAccount.mockReturnValue({ userType: USER_TYPE.PROPONENT });
    mockUseGetActivityLog.mockReturnValue({
      data: [buildLog({ note: undefined })],
      isPending: false,
    });

    render(<HistoryTable packageId="1" />);

    expect(screen.getByText("Not Accepted")).toBeInTheDocument();
    expect(screen.queryByText(/Reason for not accepting/)).not.toBeInTheDocument();
  });
});
