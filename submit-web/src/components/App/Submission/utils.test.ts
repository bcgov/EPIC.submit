import { describe, it, expect } from "vitest";
import {
  getMissingMainDocumentMessage,
  isNamedSubmissionType,
  isOptionalSubmissionItem,
  isOfficialMainPackage,
  isSubmissionItemReadyToSubmit,
  orderDocumentsBySortOrder,
} from "./utils";
import {
  MISSING_PACKAGE_FILE_MESSAGE,
  MISSING_SECTION_FILE_MESSAGE,
} from "./messages";
import {
  SUBMISSION_SORT_ORDER,
  SUBMISSION_TYPE,
  type Submission,
  type SubmissionItemStatus,
} from "@/models/Submission";
import {
  PackageType,
  SubmissionPackage,
  SubmissionPackageApprovalType,
  SubmissionPackageType,
} from "@/models/Package";

const basePackage: SubmissionPackage = {
  id: 1,
  name: "Test Package",
  status: ["SUBMITTED"],
  submitted_on: "2026-01-01T00:00:00Z",
  type_id: 1,
  type: {
    id: 1,
    name: "Additional Information" as any,
    versioning_enabled: true,
    mandatory: false,
  },
  items: [],
  account_project_id: 1,
  update_requests: [],
  all_update_requests: [],
  version: {
    id: 1,
    package_id: 1,
    version: 1,
    original_package_id: 1,
    is_approved: false,
    is_latest: true, is_enforceable: false,
  },
};

const makeItem = (overrides: Partial<{ status: SubmissionItemStatus; is_required: boolean }> = {}) => ({
  id: 1,
  status: overrides.status ?? ("COMPLETED" as const),
  type: { id: 1, name: "Section A", submission_method: "upload" },
  is_required: overrides.is_required ?? true,
});

const makeDocumentSubmission = (
  sort_order: number,
  created_date: string,
): Submission => ({
  id: 1,
  item_id: 1,
  version: "1.1",
  minor_version: 1,
  major_version: 1,
  type: SUBMISSION_TYPE.DOCUMENT,
  created_date,
  submitted_by: "user",
  status: "PENDING",
  is_updated: false,
  sort_order,
});

describe("isSubmissionItemReadyToSubmit", () => {
  it("requires an explicitly prioritized main document for document sections", () => {
    const item = {
      ...makeItem(),
      type: {
        id: 1,
        name: "Initial Project Description",
        submission_method: "DOCUMENT_UPLOAD",
      },
      submissions: [
        makeDocumentSubmission(
          SUBMISSION_SORT_ORDER.SUPPORTING_DOCUMENT,
          "2026-01-01T00:00:00Z",
        ),
      ],
    };

    expect(
      isSubmissionItemReadyToSubmit({
        submissionPackage: basePackage,
        submissionItem: item,
      }),
    ).toBe(false);
    expect(getMissingMainDocumentMessage(item)).toBe(
      MISSING_SECTION_FILE_MESSAGE,
    );
  });

  it("accepts a required document section with a main document", () => {
    const item = {
      ...makeItem(),
      type: {
        id: 1,
        name: "Engagement Plan",
        submission_method: "DOCUMENT_UPLOAD",
      },
      submissions: [
        makeDocumentSubmission(
          SUBMISSION_SORT_ORDER.MAIN_DOCUMENT,
          "2026-01-01T00:00:00Z",
        ),
      ],
    };

    expect(getMissingMainDocumentMessage(item)).toBeUndefined();
    expect(
      isSubmissionItemReadyToSubmit({
        submissionPackage: basePackage,
        submissionItem: item,
      }),
    ).toBe(true);
  });

  it("keeps the existing form-submission completion path", () => {
    const item = {
      ...makeItem(),
      type: { id: 1, name: "Form Section", submission_method: "FORM_SUBMISSION" },
    };
    expect(getMissingMainDocumentMessage(item)).toBeUndefined();
  });

  it("uses the standard missing-file wording", () => {
    expect(MISSING_SECTION_FILE_MESSAGE).toBe(
      "Upload at least one file to this section before you submit your package.",
    );
    expect(MISSING_PACKAGE_FILE_MESSAGE).toBe(
      "Upload at least one file before you submit your package.",
    );
  });

  it("names no section when the main file is missing", () => {
    const item = {
      ...makeItem(),
      type: {
        id: 1,
        name: "Geospatial Information",
        submission_method: "DOCUMENT_UPLOAD",
      },
      submissions: [],
    };

    const message = getMissingMainDocumentMessage(item);
    expect(message).toBe(MISSING_SECTION_FILE_MESSAGE);
    expect(message).not.toMatch(/GIS|Geospatial/);
  });

  it("does not require a main document for an optional document section", () => {
    const item = {
      ...makeItem({ is_required: false }),
      type: {
        id: 1,
        name: "Optional Documents",
        submission_method: "DOCUMENT_UPLOAD",
      },
      submissions: [],
    };

    expect(getMissingMainDocumentMessage(item)).toBeUndefined();
  });

  it("orders document groups by priority and then upload time", () => {
    const ordered = orderDocumentsBySortOrder([
      makeDocumentSubmission(1, "2026-01-01T00:00:00Z"),
      makeDocumentSubmission(0, "2026-01-02T00:00:00Z"),
      makeDocumentSubmission(0, "2026-01-01T00:00:00Z"),
    ]);

    expect(
      ordered.map(({ sort_order, created_date }) => [sort_order, created_date]),
    ).toEqual([
      [0, "2026-01-01T00:00:00Z"],
      [0, "2026-01-02T00:00:00Z"],
      [1, "2026-01-01T00:00:00Z"],
    ]);
  });

  it("treats a missing priority as supporting and handles invalid dates stably", () => {
    const missingPriority = {
      ...makeDocumentSubmission(0, "not-a-date"),
      sort_order: undefined,
    } as unknown as Submission;
    const laterSupporting = makeDocumentSubmission(1, "also-not-a-date");
    const ordered = orderDocumentsBySortOrder([
      laterSupporting,
      missingPriority,
    ]);

    expect(ordered).toEqual([laterSupporting, missingPriority]);
  });

  describe("Work package resubmit without update requests (pre-ack)", () => {
    it("returns false for required item that is not completed", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: basePackage,
        submissionItem: makeItem({ status: "NEW", is_required: true }),
      });
      expect(result).toBe(false);
    });

    it("returns true for required item with COMPLETED status", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: basePackage,
        submissionItem: makeItem({ status: "COMPLETED", is_required: true }),
      });
      expect(result).toBe(true);
    });

    it("returns true for required item with SUBMITTED status", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: basePackage,
        submissionItem: makeItem({ status: "SUBMITTED", is_required: true }),
      });
      expect(result).toBe(true);
    });

    it("returns true for optional item regardless of status", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: basePackage,
        submissionItem: makeItem({ status: "NEW", is_required: false }),
      });
      expect(result).toBe(true);
    });
  });

  describe("Package with update requests (update-request-gated resubmit)", () => {
    const pkgWithRequests: SubmissionPackage = {
      ...basePackage,
      update_requests: [
        {
          id: 1,
          submission_item_types: [1],
          reason: "Need docs",
          created_date: "2026-01-01",
          created_by: "staff",
          submission_package_id: 1,
          active: true,
          type: "UPDATE",
          note: "",
          status: "OPEN",
        },
      ],
    };

    it("returns true for all items when package has update requests", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: pkgWithRequests,
        submissionItem: makeItem({ status: "NEW", is_required: true }),
      });
      expect(result).toBe(true);
    });

    it("returns true for incomplete required item with update requests", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: pkgWithRequests,
        submissionItem: makeItem({
          status: "PARTIALLY_COMPLETED",
          is_required: true,
        }),
      });
      expect(result).toBe(true);
    });
  });

  describe("First submission (not yet submitted)", () => {
    const unsubmittedPackage: SubmissionPackage = {
      ...basePackage,
      submitted_on: undefined as any,
    };

    it("returns false for required item that is not completed", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: unsubmittedPackage,
        submissionItem: makeItem({ status: "NEW", is_required: true }),
      });
      expect(result).toBe(false);
    });

    it("returns true for required item with COMPLETED status", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: unsubmittedPackage,
        submissionItem: makeItem({ status: "COMPLETED", is_required: true }),
      });
      expect(result).toBe(true);
    });

    it("returns true for optional item on first submission", () => {
      const result = isSubmissionItemReadyToSubmit({
        submissionPackage: unsubmittedPackage,
        submissionItem: makeItem({ status: "NEW", is_required: false }),
      });
      expect(result).toBe(true);
    });
  });
});

describe("isOptionalSubmissionItem", () => {
  it("is optional when the package type does not require the item", () => {
    expect(isOptionalSubmissionItem({ is_required: false })).toBe(true);
  });

  it("is not optional when the item is required", () => {
    expect(isOptionalSubmissionItem({ is_required: true })).toBe(false);
  });

  it("is not optional when the flag is missing", () => {
    expect(isOptionalSubmissionItem({})).toBe(false);
  });
});
describe("isOfficialMainPackage", () => {
  it("treats a mandatory package type as an official main EA package", () => {
    expect(isOfficialMainPackage({ mandatory: true })).toBe(true);
  });

  it("does not treat a non-mandatory package type as an official main EA package", () => {
    expect(isOfficialMainPackage({ mandatory: false })).toBe(false);
  });

  it("does not treat a mandatory named submission (type A) as an official main package", () => {
    expect(
      isOfficialMainPackage({
        mandatory: true,
        name: "Documents related to Process Planning" as SubmissionPackageType,
        approval_type: SubmissionPackageApprovalType.A,
      }),
    ).toBe(false);
  });
});

describe("isNamedSubmissionType", () => {
  const type = (name: string, approval_type?: SubmissionPackageApprovalType) => ({
    name: name as SubmissionPackageType,
    approval_type,
  });

  it("accepts Additional Information and other approval type A package types", () => {
    expect(isNamedSubmissionType(type("Additional Information", SubmissionPackageApprovalType.A))).toBe(true);
    expect(isNamedSubmissionType(type("Documents related to Process Planning", SubmissionPackageApprovalType.A))).toBe(true);
  });

  it("ignores versioning and the mandatory flag", () => {
    expect(
      isNamedSubmissionType({
        ...type("Draft documents related to Process Planning", SubmissionPackageApprovalType.A),
        versioning_enabled: true,
        mandatory: true,
      } as Partial<PackageType>),
    ).toBe(true);
  });

  it("rejects the Report type even though it is type A", () => {
    expect(isNamedSubmissionType(type("Report", SubmissionPackageApprovalType.A))).toBe(false);
  });

  it("rejects approval types B and C and types without an approval type", () => {
    expect(isNamedSubmissionType(type("EA Revised Application", SubmissionPackageApprovalType.B))).toBe(false);
    expect(isNamedSubmissionType(type("Other", SubmissionPackageApprovalType.C))).toBe(false);
    expect(isNamedSubmissionType(type("IEM"))).toBe(false);
  });

  it("rejects a missing package type", () => {
    expect(isNamedSubmissionType(undefined)).toBe(false);
    expect(isNamedSubmissionType(null)).toBe(false);
  });
});
