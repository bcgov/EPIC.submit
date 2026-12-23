import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SubmissionPackage } from "@/models/Package";
import { USER_TYPE } from "@/models/User";
import { InfoBox } from "./index";

const mockAccount = vi.fn();
vi.mock("@/store/accountStore", () => ({ useAccount: () => mockAccount() }));
vi.mock("./SubmissionHistory", () => ({
  SubmissionHistory: () => <div>Submission History</div>,
}));

it("shows submission history only to staff", () => {
  const pkg = { id: 1, type: { name: "Report" } } as SubmissionPackage;
  mockAccount.mockReturnValue({ userType: USER_TYPE.PROPONENT });
  const { rerender } = render(<InfoBox submissionPackage={pkg} />);
  expect(screen.queryByText("Submission History")).toBeNull();

  mockAccount.mockReturnValue({ userType: USER_TYPE.STAFF });
  rerender(<InfoBox submissionPackage={pkg} />);
  expect(screen.getByText("Submission History")).toBeInTheDocument();
});
