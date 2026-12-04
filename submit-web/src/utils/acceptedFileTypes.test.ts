import { describe, expect, it } from "vitest";
import {
  buildDropzoneAccept,
  buildInputAccept,
  getAcceptedFileTypes,
  isAcceptedFileName,
} from "./acceptedFileTypes";
import { DEFAULT_ACCEPTED_FILE_TYPES, PDF_ONLY_FILE_TYPES } from "./constants";
import { S3_FOLDER } from "@/models/documentUploadConfig";

describe("getAcceptedFileTypes", () => {
  it("uses the destination's own file types", () => {
    expect(getAcceptedFileTypes({ destination: S3_FOLDER.IPDS })).toEqual([
      "pdf",
    ]);
  });

  it("lets a section override its destination", () => {
    expect(
      getAcceptedFileTypes({
        destination: S3_FOLDER.IPDS,
        acceptedFileTypes: ["shp", "zip"],
      }),
    ).toEqual(["shp", "zip"]);
  });

  it("falls back to the default types when nothing is declared", () => {
    expect(
      getAcceptedFileTypes({ destination: S3_FOLDER.MANAGEMENT_PLANS }),
    ).toEqual(DEFAULT_ACCEPTED_FILE_TYPES);
  });
});

describe("buildDropzoneAccept", () => {
  it("accepts only PDF for a PDF only section", () => {
    expect(buildDropzoneAccept(PDF_ONLY_FILE_TYPES)).toEqual({
      "application/pdf": [".pdf"],
    });
  });

  it("maps every default type to its MIME type", () => {
    const accept = buildDropzoneAccept(DEFAULT_ACCEPTED_FILE_TYPES);
    expect(Object.values(accept).flat().sort()).toEqual(
      [".doc", ".docx", ".pdf", ".xls", ".xlsx"],
    );
  });
});

describe("buildInputAccept", () => {
  it("lists the extensions for a file input", () => {
    expect(buildInputAccept(["pdf", ".DOCX"])).toBe(".pdf,.docx");
  });
});

describe("isAcceptedFileName", () => {
  it.each([
    ["report.pdf", true],
    ["REPORT.PDF", true],
    ["ipd.v2.pdf", true],
    ["report.docx", false],
    ["report", false],
    ["report.pdf.exe", false],
  ])("checks %s against pdf only", (name, expected) => {
    expect(isAcceptedFileName(name, PDF_ONLY_FILE_TYPES)).toBe(expected);
  });
});
