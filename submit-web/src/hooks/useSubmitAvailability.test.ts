import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSubmitAvailability } from "./useSubmitAvailability";
import { PackageStatus, SubmissionPackage } from "@/models/Package";

const baseWorkPackage: SubmissionPackage = {
  id: 1,
  name: "Work Package",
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
  account_project_work: { id: 1, work_id: 10, work: { id: 10 } } as any,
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

const baseMPPackage: SubmissionPackage = {
  ...baseWorkPackage,
  name: "MP Package",
  type: {
    id: 2,
    name: "Management Plan" as any,
    versioning_enabled: true,
    mandatory: false,
  },
  account_project_work: undefined,
};

describe("useSubmitAvailability", () => {
  describe("Work package pre-acknowledgement (Rule 1)", () => {
    it("returns isSubmitDisabled=false for submitted work package without update requests", () => {
      const { result } = renderHook(() =>
        useSubmitAvailability(baseWorkPackage),
      );
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it("returns isSubmitDisabled=false for work package with no updated items and no requests", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        update_requests: [],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(false);
    });
  });

  describe("Work package post-acknowledgement (Rule 2)", () => {
    it("returns isSubmitDisabled=true when acknowledged with no open requests", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        status: ["ACKNOWLEDGED"],
        update_requests: [],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it("returns isSubmitDisabled=true when acknowledged with a new pending document and no open requests", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        status: ["ACKNOWLEDGED"],
        update_requests: [],
        items: [
          {
            submissions: [{ is_updated: true, status: "PENDING" }],
          } as any,
        ],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.hasUpdatedItems).toBe(true);
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it("returns isSubmitDisabled=true when withdrawn with a new pending document", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        status: ["WITHDRAWN"],
        items: [
          {
            submissions: [{ is_updated: true, status: "PENDING" }],
          } as any,
        ],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it("returns isSubmitDisabled=false when acknowledged with open requests", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        status: ["ACKNOWLEDGED"],
        update_requests: [
          {
            id: 1,
            submission_item_types: [1],
            reason: "Need update",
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
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it("returns isSubmitDisabled=true when acknowledging withdrew the only request", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        status: ["ACKNOWLEDGED"],
        update_requests: [],
        all_update_requests: [
          {
            id: 1,
            submission_item_types: [1],
            reason: "Need update",
            created_date: "2026-01-01",
            created_by: "staff",
            submission_package_id: 1,
            active: false,
            type: "UPDATE",
            note: "",
            status: "CLOSED",
          },
        ],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(true);
    });
  });

  describe("Types A and B are locked once acknowledged", () => {
    const openRequest = {
      id: 1,
      submission_item_types: [1],
      reason: "Need update",
      created_date: "2026-01-01",
      created_by: "staff",
      submission_package_id: 1,
      active: true,
      type: "UPDATE",
      note: "",
      status: "OPEN",
    } as SubmissionPackage["update_requests"][number];

    const withType = (
      approvalType: "A" | "B" | "C",
      overrides: Partial<SubmissionPackage>,
    ): SubmissionPackage => ({
      ...baseWorkPackage,
      type: { ...baseWorkPackage.type, approval_type: approvalType as any },
      ...overrides,
    });

    it.each(["A", "B"] as const)(
      "keeps type %s locked after acknowledgement even with an open update request",
      (approvalType) => {
        const pkg = withType(approvalType, {
          status: ["ACKNOWLEDGED"],
          update_requests: [openRequest],
        });
        const { result } = renderHook(() => useSubmitAvailability(pkg));
        expect(result.current.isSubmitDisabled).toBe(true);
      },
    );

    it.each(["A", "B"] as const)(
      "keeps type %s locked after acknowledgement with no update request",
      (approvalType) => {
        const pkg = withType(approvalType, { status: ["ACKNOWLEDGED"] });
        const { result } = renderHook(() => useSubmitAvailability(pkg));
        expect(result.current.isSubmitDisabled).toBe(true);
      },
    );

    it.each(["A", "B"] as const)(
      "lets type %s resubmit at any time before acknowledgement",
      (approvalType) => {
        const pkg = withType(approvalType, { status: ["READY_FOR_ACKNOWLEDGEMENT"] });
        const { result } = renderHook(() => useSubmitAvailability(pkg));
        expect(result.current.isSubmitDisabled).toBe(false);
      },
    );

    it("lets type C resubmit after acknowledgement only with an open update request", () => {
      const acknowledged = { status: ["ACKNOWLEDGED", "READY_FOR_APPROVAL"] as PackageStatus[] };
      const withRequest = withType("C", { ...acknowledged, update_requests: [openRequest] });
      const withoutRequest = withType("C", acknowledged);

      expect(
        renderHook(() => useSubmitAvailability(withRequest)).result.current.isSubmitDisabled,
      ).toBe(false);
      expect(
        renderHook(() => useSubmitAvailability(withoutRequest)).result.current.isSubmitDisabled,
      ).toBe(true);
    });

    it.each(["APPROVED", "NOT_APPROVED", "ACCEPTED", "NOT_ACCEPTED"] as PackageStatus[])(
      "locks type C once it is %s, even with an open update request",
      (decision) => {
        const pkg = withType("C", {
          status: ["ACKNOWLEDGED", decision],
          update_requests: [openRequest],
        });
        const { result } = renderHook(() => useSubmitAvailability(pkg));
        expect(result.current.isSubmitDisabled).toBe(true);
      },
    );
  });

  describe("MP/IEM package (Rule 3)", () => {
    it("returns isSubmitDisabled=true for submitted MP with no update requests", () => {
      const { result } = renderHook(() => useSubmitAvailability(baseMPPackage));
      expect(result.current.isSubmitDisabled).toBe(true);
    });

    it("returns isSubmitDisabled=false for MP with open update request", () => {
      const pkg: SubmissionPackage = {
        ...baseMPPackage,
        update_requests: [
          {
            id: 1,
            submission_item_types: [1],
            reason: "Need update",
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
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(false);
    });

    it("returns isSubmitDisabled=false for MP with pending review request", () => {
      const pkg: SubmissionPackage = {
        ...baseMPPackage,
        update_requests: [
          {
            id: 1,
            submission_item_types: [1],
            reason: "Revision",
            created_date: "2026-01-01",
            created_by: "staff",
            submission_package_id: 1,
            active: true,
            type: "REVIEW",
            note: "",
            status: "PENDING_REVIEW",
          },
        ],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(false);
    });
  });

  describe("Updated items override", () => {
    it("returns isSubmitDisabled=false when package has updated items regardless of status", () => {
      const pkg: SubmissionPackage = {
        ...baseMPPackage,
        items: [
          {
            id: 1,
            type_id: 1,
            type: { id: 1, name: "Section", submission_method: "upload" },
            status: "SUBMITTED",
            submissions: [
              {
                id: 1,
                type: "DOCUMENT",
                is_updated: true,
                status: "PENDING",
              } as any,
            ],
          } as any,
        ],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(false);
    });
  });

  describe("Decided packages", () => {
    it.each<PackageStatus>([
      "APPROVED",
      "ACCEPTED",
      "REJECTED",
      "NOT_APPROVED",
      "NOT_ACCEPTED",
    ])(
      "returns isSubmitDisabled=true for a %s work package",
      (status) => {
        const pkg: SubmissionPackage = { ...baseWorkPackage, status: [status] };
        const { result } = renderHook(() => useSubmitAvailability(pkg));
        expect(result.current.isSubmitDisabled).toBe(true);
      },
    );
    it("returns isSubmitDisabled=true for an approved package with a new pending document", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        status: ["APPROVED"],
        items: [
          {
            submissions: [{ is_updated: true, status: "PENDING" }],
          } as any,
        ],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(true);
    });
    it("returns isSubmitDisabled=true for a completed package", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        completed_on: "2026-02-01T00:00:00Z",
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isSubmitDisabled).toBe(true);
    });
  });

  describe("Package state flags", () => {
    it("correctly identifies withdrawn package", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        status: ["WITHDRAWN"],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isPackageWithdrawn).toBe(true);
    });

    it("correctly identifies acknowledged package", () => {
      const pkg: SubmissionPackage = {
        ...baseWorkPackage,
        status: ["ACKNOWLEDGED"],
      };
      const { result } = renderHook(() => useSubmitAvailability(pkg));
      expect(result.current.isPackageAcknowledged).toBe(true);
    });
  });
});
