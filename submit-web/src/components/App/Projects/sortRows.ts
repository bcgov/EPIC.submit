import { ConditionNumber } from "@/models/Condition";

export type SortMode = "condition" | "date";

type Condition = [
  ConditionNumber | null | undefined,
  string | null | undefined,
];

/**
 * Natural ascending comparison on condition number (7 < 7A < 10 < A2 < A10),
 * then subsection, so rows sort 6.2 < 13.4 < 19.4 < 19.10 (not
 * lexicographically). Rows without a condition number sort last.
 */
const compareConditions = (
  [aNum, aSub]: Condition,
  [bNum, bSub]: Condition,
): number => {
  const a = String(aNum ?? "");
  const b = String(bNum ?? "");
  if (!a !== !b) return a ? -1 : 1;
  const numDiff = a.localeCompare(b, "en", {
    numeric: true,
    sensitivity: "base",
  });
  if (numDiff) return numDiff;
  const subDiff = Number(aSub ?? 0) - Number(bSub ?? 0);
  return Number.isNaN(subDiff) ? 0 : subDiff;
};

const toTime = (date?: string | null) => {
  const time = date ? Date.parse(date) : NaN;
  return Number.isNaN(time) ? null : time;
};

/**
 * Returns a sorted copy of rows. "condition" sorts by condition number
 * ascending; "date" sorts most recent first, with undated rows last ordered
 * by condition. The sort is stable, so ties keep their incoming order.
 */
export const sortRows = <T>(
  rows: T[],
  mode: SortMode,
  getCondition: (row: T) => Condition,
  getDate: (row: T) => string | null | undefined,
): T[] =>
  [...rows].sort((a, b) => {
    if (mode === "date") {
      const aTime = toTime(getDate(a));
      const bTime = toTime(getDate(b));
      if (aTime !== bTime) {
        if (aTime === null) return 1;
        if (bTime === null) return -1;
        return bTime - aTime;
      }
    }
    return compareConditions(getCondition(a), getCondition(b));
  });
