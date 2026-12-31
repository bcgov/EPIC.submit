import { describe, it, expect } from "vitest";
import { SubmissionPackage } from "@/models/Package";
import { TrackWork } from "@/models/TrackWork";
import { groupWorkPackagesByPhase, hasArchivedBeforePhase } from "./workPhaseCards";

const work = {
  id: 1,
  project_id: 1,
  current_phase_id: 3,
  current_phase: { id: 3, name: "DPD", sort_order: 3 },
  phase_label: "DPD/Readiness Decision",
  accepts_submissions: true,
} as TrackWork;

const pkg = (
  id: number,
  phaseIds: number[],
  phase_label: string | null = null,
): SubmissionPackage =>
  ({
    id,
    type: {
      phase_label,
      phases: phaseIds.map((phaseId) => ({
        id: phaseId,
        name: `Phase ${phaseId}`,
        sort_order: phaseId,
      })),
    },
  }) as unknown as SubmissionPackage;

describe("groupWorkPackagesByPhase", () => {
  it("returns only the current card when every package is in the current phase", () => {
    const cards = groupWorkPackagesByPhase(work, [pkg(1, [3, 4])]);

    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ isCurrent: true, status: "Submitting documents for DPD/Readiness Decision" });
  });

  it("puts an earlier-phase package on its own card above the current card", () => {
    const cards = groupWorkPackagesByPhase(work, [
      pkg(1, [3, 4]),
      pkg(2, [1, 2], "Pre-EA/Early Engagement"),
    ]);

    expect(cards.map((card) => card.isCurrent)).toEqual([false, true]);
    expect(cards[0].status).toBe("Submitting documents for Pre-EA/Early Engagement");
    expect(cards[0].packages.map((p) => p.id)).toEqual([2]);
    expect(cards[1].packages.map((p) => p.id)).toEqual([1]);
  });

  it("orders several earlier phases by phase and shares a card between packages of one phase range", () => {
    const earlierWork = {
      ...work,
      current_phase_id: 5,
      current_phase: { id: 5, name: "Phase 5", sort_order: 5 },
    } as TrackWork;

    const cards = groupWorkPackagesByPhase(earlierWork, [
      pkg(1, [3, 4]),
      pkg(2, [1, 2]),
      pkg(3, [1, 2]),
    ]);

    expect(cards.map((card) => card.packages.map((p) => p.id))).toEqual([[2, 3], [1], []]);
  });

  it("keeps a package type mapped to both phases, or to no phase, on the current card", () => {
    const cards = groupWorkPackagesByPhase(work, [pkg(1, [2, 3]), pkg(2, [])]);

    expect(cards).toHaveLength(1);
    expect(cards[0].packages.map((p) => p.id)).toEqual([1, 2]);
  });

  it("falls back to the earliest phase name when an earlier type has no label", () => {
    const cards = groupWorkPackagesByPhase(work, [pkg(1, [1, 2])]);

    expect(cards[0].status).toBe("Phase 1");
  });

  it("always returns the current card, even without packages", () => {
    const cards = groupWorkPackagesByPhase(work, []);

    expect(cards).toHaveLength(1);
    expect(cards[0].noSubmissionsOpen).toBe(false);
  });

  it("marks the current card as having no submissions open when the phase accepts none", () => {
    const cards = groupWorkPackagesByPhase(
      { ...work, accepts_submissions: false, phase_label: null } as TrackWork,
      [],
    );

    expect(cards[0]).toMatchObject({ noSubmissionsOpen: true, status: "DPD" });
  });

  it("does not mark no submissions open when a package is on the current card", () => {
    const cards = groupWorkPackagesByPhase(
      { ...work, accepts_submissions: false } as TrackWork,
      [pkg(1, [3])],
    );

    expect(cards[0].noSubmissionsOpen).toBe(false);
  });
});

describe("hasArchivedBeforePhase", () => {
  const card = (phaseOrder: number | null) =>
    ({ phaseOrder }) as Parameters<typeof hasArchivedBeforePhase>[0];

  it("is true when archived documents are from an earlier phase", () => {
    expect(hasArchivedBeforePhase(card(3), [1])).toBe(true);
  });

  it("is false when archived documents are not earlier than the card's phase", () => {
    expect(hasArchivedBeforePhase(card(3), [3, 4])).toBe(false);
  });

  it("is false without archived documents or without a phase order", () => {
    expect(hasArchivedBeforePhase(card(3), [])).toBe(false);
    expect(hasArchivedBeforePhase(card(3))).toBe(false);
    expect(hasArchivedBeforePhase(card(null), [1])).toBe(false);
  });
});