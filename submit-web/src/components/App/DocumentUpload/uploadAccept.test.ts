import { describe, expect, it } from "vitest";
import { buildAccept } from "./uploadAccept";

describe("buildAccept", () => {
  it("maps each extension to its mime types", () => {
    const accept = buildAccept(["pdf"]);

    expect(accept["application/pdf"]).toEqual([".pdf"]);
  });

  it("ignores a leading dot and the case of an extension", () => {
    expect(buildAccept([".PDF"])["application/pdf"]).toEqual([".pdf"]);
  });

  it("does not repeat an extension", () => {
    expect(buildAccept(["pdf", "pdf"])["application/pdf"]).toEqual([".pdf"]);
  });

  it("falls back to a generic type for an unknown extension", () => {
    expect(buildAccept(["xyz"])["application/octet-stream"]).toEqual([".xyz"]);
  });

  it("returns nothing for an empty list", () => {
    expect(buildAccept([])).toEqual({});
  });
});
