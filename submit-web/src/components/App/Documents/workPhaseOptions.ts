import { DocumentWorkPhase } from "@/models/DocumentWorkPhase";
import { NonWorkPackageMap } from "@/models/NonWorkPackageMap";

/**
 * A Work/Phase filter option. `value` is the key sent to the API as `work_phase`:
 * `work_phase:<track_work_id>:<phase label>` for a work and the phase its documents were submitted for,
 * `non_work:<CODE>` for non-work package maps.
 */
export type WorkPhaseOption = {
  value: string;
  label: string;
};

export const workPhaseLabelKey = (workId: number, phase: string) =>
  `work_phase:${workId}:${phase}`;
export const nonWorkPhaseKey = (code: string) => `non_work:${code}`;

const SUBMITTED_FOR_SEPARATOR = " - Submitted for - ";

const formatLabel = (work: string, phase: string) =>
  [work, phase].filter(Boolean).join(SUBMITTED_FOR_SEPARATOR);

/**
 * Build the Work/Phase options from the phases the project's documents were submitted for and its
 * eligible non-work package maps. Options read "<work> - Submitted for - <phase>".
 */
export const buildWorkPhaseOptions = (
  documentWorkPhases: DocumentWorkPhase[] = [],
  nonWorkPackageMaps: NonWorkPackageMap[] = [],
): WorkPhaseOption[] => {
  const options = new Map<string, WorkPhaseOption>();

  documentWorkPhases.forEach(({ work_id, work_title, phase }) => {
    const label = formatLabel(work_title ?? "", phase);
    if (!work_id || !phase || !label) return;
    const value = workPhaseLabelKey(work_id, phase);
    options.set(value, { value, label });
  });

  nonWorkPackageMaps.forEach((packageMap) => {
    const value = nonWorkPhaseKey(packageMap.code);
    options.set(value, {
      value,
      label: formatLabel(packageMap.work_label, packageMap.phase_label),
    });
  });

  return Array.from(options.values());
};
