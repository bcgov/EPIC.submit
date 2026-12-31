/**
 * A work and the phase label its documents were submitted for.
 * `phase` is the package type's phase label, or the work's phase name when the package type has none.
 */
export type DocumentWorkPhase = {
  work_id: number;
  work_title: string | null;
  phase: string;
};
