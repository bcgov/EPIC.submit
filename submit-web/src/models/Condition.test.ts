import { describe, expect, it } from "vitest";
import { getConsultationParties } from "./Condition";

describe("getConsultationParties", () => {
  it("preserves each listed party, including names containing commas", () => {
    expect(getConsultationParties([" Office, Region A ", "Nation B"])).toEqual([
      "Office, Region A",
      "Nation B",
    ]);
  });
  it("reads a comma-separated historical snapshot", () => {
    expect(getConsultationParties(" ENV, , EMPR ")).toEqual(["ENV", "EMPR"]);
  });
  it.each([null, undefined, "", " , "])(
    "renders no parties for %s",
    (value) => {
      expect(getConsultationParties(value)).toEqual([]);
    },
  );
});
