import { describe, it, expect } from "vitest";
import { getSubmissionItemLabel } from "@/utils";
import { SUBMISSION_ITEM_TYPE } from "@/models/SubmissionItem";

describe("getSubmissionItemLabel", () => {
  it("shows the Additional Information files section as Files/Documents", () => {
    expect(getSubmissionItemLabel("Upload Files/Documents")).toBe(
      "Files/Documents",
    );
  });

  it("keeps the DB type name unchanged", () => {
    expect(SUBMISSION_ITEM_TYPE.UPLOAD_DOCUMENT).toBe("Upload Files/Documents");
  });

  it("returns unknown type names as-is", () => {
    expect(getSubmissionItemLabel("Something Else")).toBe("Something Else");
  });
});
