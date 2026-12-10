import { describe, expect, it } from "vitest";
import { getFileLimitError, toAcceptAttribute } from "./fileLimits";

const makeFile = (name: string, sizeBytes = 10) => {
  const file = new File(["x"], name);
  Object.defineProperty(file, "size", { value: sizeBytes });
  return file;
};

describe("getFileLimitError", () => {
  it("returns nothing when no limits are set", () => {
    expect(getFileLimitError(makeFile("a.exe", 1e12), {})).toBeUndefined();
  });

  it("rejects a file type that is not accepted", () => {
    expect(
      getFileLimitError(makeFile("a.exe"), { acceptedFileTypes: ["pdf", "docx"] }),
    ).toBe("Only .pdf, .docx files are allowed.");
  });

  it("accepts a listed file type regardless of case", () => {
    expect(
      getFileLimitError(makeFile("A.PDF"), { acceptedFileTypes: ["pdf"] }),
    ).toBeUndefined();
  });

  it("rejects a file over the size limit", () => {
    expect(
      getFileLimitError(makeFile("a.pdf", 2 * 1024 * 1024 + 1), { maxFileSizeMb: 2 }),
    ).toBe("Files must be 2 MB or smaller.");
  });

  it("accepts a file exactly at the size limit", () => {
    expect(
      getFileLimitError(makeFile("a.pdf", 2 * 1024 * 1024), { maxFileSizeMb: 2 }),
    ).toBeUndefined();
  });
});

describe("toAcceptAttribute", () => {
  it("joins the extensions with dots", () => {
    expect(toAcceptAttribute(["pdf", "doc"])).toBe(".pdf,.doc");
  });

  it.each([undefined, []])("returns undefined for %j", (types) => {
    expect(toAcceptAttribute(types)).toBeUndefined();
  });
});
