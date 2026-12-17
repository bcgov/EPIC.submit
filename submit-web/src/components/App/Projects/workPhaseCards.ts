import { SubmissionPackage } from "@/models/Package";
import { TrackWork } from "@/models/TrackWork";
import {
  PROJECT_STATUS,
  getSubmissionPhaseStatus,
} from "@/components/Shared/ProjectStatus/constants";

/** One card of a work: the current phase, or an earlier phase that still holds packages. */
export type WorkPhaseCard = {
  key: string;
  isCurrent: boolean;
  /** Status line, e.g. "Submitting documents for Pre-EA/Early Engagement". */
  status: string;
  packages: SubmissionPackage[];
  /** Sort order of the card's phase; archived documents from a lower order are "previous phases". */
  phaseOrder: number | null;
  /** True for the current card when its phase has no package type and nothing is open. */
  noSubmissionsOpen: boolean;
};

const sortOrder = (phase: { sort_order?: number | null }) =>
  phase.sort_order ?? 0;

/** Whether the package belongs to the card of the work's current phase. */
const isCurrentPhasePackage = (
  pkg: SubmissionPackage,
  currentPhaseId: number | undefined,
): boolean => {
  const phases = pkg.type.phases ?? [];
  return (
    currentPhaseId == null ||
    phases.length === 0 ||
    phases.some((phase) => phase.id === currentPhaseId)
  );
};

const earlierPhaseCard = (packages: SubmissionPackage[]): WorkPhaseCard => {
  const phases = packages[0].type.phases ?? [];
  const earliest = [...phases].sort((a, b) => sortOrder(a) - sortOrder(b))[0];
  return {
    key: phases.map((phase) => phase.id).sort().join("-"),
    isCurrent: false,
    status: getSubmissionPhaseStatus(
      packages.find((pkg) => pkg.type.phase_label)?.type.phase_label,
      earliest.name,
    ),
    packages,
    phaseOrder: sortOrder(earliest),
    noSubmissionsOpen: false,
  };
};

/**
 * Split a work's packages into cards, one per phase. Packages whose type is
 * not mapped to the work's current phase (earlier-phase packages that still
 * need action) get their own card above the current phase's card, ordered by
 * phase. The current card is always returned, last.
 */
export const groupWorkPackagesByPhase = (
  work: TrackWork,
  packages: SubmissionPackage[],
): WorkPhaseCard[] => {
  const currentPhaseId = work.current_phase_id ?? work.current_phase?.id;
  const current: SubmissionPackage[] = [];
  const earlierByKey = new Map<string, SubmissionPackage[]>();
  packages.forEach((pkg) => {
    if (isCurrentPhasePackage(pkg, currentPhaseId)) {
      current.push(pkg);
      return;
    }
    const key = earlierPhaseCard([pkg]).key;
    earlierByKey.set(key, [...(earlierByKey.get(key) ?? []), pkg]);
  });
  const earlierCards = [...earlierByKey.values()]
    .map(earlierPhaseCard)
    .sort((a, b) => (a.phaseOrder ?? 0) - (b.phaseOrder ?? 0));
  const currentCard: WorkPhaseCard = {
    key: "current",
    isCurrent: true,
    status: getSubmissionPhaseStatus(
      work.phase_label,
      work.current_phase?.name || PROJECT_STATUS.POST_DECISION,
    ),
    packages: current,
    phaseOrder: work.current_phase?.sort_order ?? null,
    noSubmissionsOpen: work.accepts_submissions === false && current.length === 0,
  };
  return [...earlierCards, currentCard];
};

/** Whether documents archived from an earlier phase than the card's phase exist. */
export const hasArchivedBeforePhase = (
  card: WorkPhaseCard,
  archivedPhaseSortOrders: number[] = [],
): boolean =>
  card.phaseOrder != null &&
  archivedPhaseSortOrders.some((order) => order < card.phaseOrder!);