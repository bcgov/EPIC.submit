import { describe, expect, it } from "vitest";
import { SubmissionPackage } from "@/models/Package";
import { getUnverifiedChanges } from "./unverifiedChanges";

type SubmissionOverrides = Record<string, unknown>;

const submission = (overrides: SubmissionOverrides = {}) => ({
  id: 1,
  type: "DOCUMENT",
  status: "SUBMITTED",
  is_updated: true,
  minor_version: 1,
  submitted_document: { name: "plan.pdf", is_virus_rejected: false },
  ...overrides,
});

const buildPackage = (
  submissions: ReturnType<typeof submission>[],
  overrides: Record<string, unknown> = {},
) =>
  ({
    account_project_work: { id: 10 },
    items: [{ type: { name: "Engagement Plan" }, submissions }],
    ...overrides,
  }) as unknown as SubmissionPackage;

describe("getUnverifiedChanges", () => {
  it("lists a new document with its section and file name", () => {
    const result = getUnverifiedChanges(buildPackage([submission()]));

    expect(result).toEqual([
      {
        submissionId: 1,
        sectionName: "Engagement Plan",
        fileName: "plan.pdf",
        badge: "NEW_DOCUMENT",
        isGeospatial: false,
      },
    ]);
  });

  it("names the section as the page does", () => {
    const result = getUnverifiedChanges(
      buildPackage([submission()], {
        items: [
          { type: { name: "Upload Files/Documents" }, submissions: [submission()] },
        ],
      }),
    );

    expect(result[0].sectionName).toBe("Files/Documents");
  });

  it("marks documents in the Geospatial Information section", () => {
    const result = getUnverifiedChanges(
      buildPackage([submission()], {
        items: [
          { type: { name: "Geospatial Information" }, submissions: [submission()] },
        ],
      }),
    );

    expect(result[0].isGeospatial).toBe(true);
  });

  it("labels a replaced document as a new version", () => {
    const result = getUnverifiedChanges(
      buildPackage([submission({ minor_version: 2 })]),
    );

    expect(result[0].badge).toBe("NEW_VERSION");
  });

  it("leaves out verified documents", () => {
    const result = getUnverifiedChanges(
      buildPackage([submission({ status: "VERIFIED", is_updated: false })]),
    );

    expect(result).toEqual([]);
  });

  it("leaves out documents that are not flagged as updated", () => {
    expect(
      getUnverifiedChanges(buildPackage([submission({ is_updated: false })])),
    ).toEqual([]);
  });

  it("leaves out virus-rejected documents", () => {
    const result = getUnverifiedChanges(
      buildPackage([
        submission({
          submitted_document: { name: "bad.pdf", is_virus_rejected: true },
        }),
      ]),
    );

    expect(result).toEqual([]);
  });

  it("leaves out forms", () => {
    expect(
      getUnverifiedChanges(buildPackage([submission({ type: "FORM" })])),
    ).toEqual([]);
  });

  it("returns nothing for packages without a work link", () => {
    const result = getUnverifiedChanges(
      buildPackage([submission()], { account_project_work: undefined }),
    );

    expect(result).toEqual([]);
  });

  it("returns nothing when there is no package", () => {
    expect(getUnverifiedChanges(undefined)).toEqual([]);
  });
});
