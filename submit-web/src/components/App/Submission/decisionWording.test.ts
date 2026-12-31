import { describe, it, expect } from "vitest";
import { getDecisionActions } from "./decisionWording";
import { SubmissionPackageType } from "@/models/Package";

describe("getDecisionActions", () => {
  it("words the Revised Application decision as Accepted / Not Accepted", () => {
    expect(getDecisionActions(SubmissionPackageType.REVISED_APPLICATION)).toEqual({
      wording: "acceptance",
      positiveStatus: "ACCEPTED",
      positiveButtonLabel: "Accept Submission",
      negativeButtonLabel: "Not Accepted",
    });
  });

  it("keeps the Approve / Not Approved wording for the IPD", () => {
    expect(getDecisionActions("Initial Project Description")).toEqual({
      wording: "approval",
      positiveStatus: "APPROVED",
      positiveButtonLabel: "Approve Submission",
      negativeButtonLabel: "Not Approved",
    });
  });

  it("falls back to the approval wording when the type is unknown", () => {
    expect(getDecisionActions(undefined).wording).toBe("approval");
  });
});
