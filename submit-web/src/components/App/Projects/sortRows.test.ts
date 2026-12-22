import { describe, expect, it } from "vitest";
import { sortRows } from "./sortRows";

type Row = { id: string; num: string | number | null; sub?: string; date?: string };

const rows: Row[] = [
  { id: "19.10", num: 19, sub: "10", date: "2026-03-01" },
  { id: "19.4", num: 19, sub: "4" },
  { id: "6.2", num: 6, sub: "2", date: "2026-01-15" },
  { id: "none", num: null, date: "2026-05-01" },
  { id: "13.4", num: 13, sub: "4" },
];
const sort = (mode: "condition" | "date") =>
  sortRows(rows, mode, (r) => [r.num, r.sub], (r) => r.date).map((r) => r.id);

describe("sortRows", () => {
  it("sorts by condition number then subsection numerically, missing last", () => {
    expect(sort("condition")).toEqual(["6.2", "13.4", "19.4", "19.10", "none"]);
  });

  it("sorts alphanumeric condition numbers naturally, whether text or number", () => {
    const numbers = ["B1", "A10", 10, null, "a2", "7A", "A1", 7, "2", "1"];
    expect(
      sortRows(numbers, "condition", (n) => [n, null], () => null),
    ).toEqual(["1", "2", 7, "7A", 10, "A1", "a2", "A10", "B1", null]);
  });

  it("sorts by date most recent first, undated rows last by condition", () => {
    expect(sort("date")).toEqual(["none", "19.10", "6.2", "13.4", "19.4"]);
  });

  it("does not mutate the input", () => {
    sort("date");
    expect(rows[0].id).toBe("19.10");
  });
});
