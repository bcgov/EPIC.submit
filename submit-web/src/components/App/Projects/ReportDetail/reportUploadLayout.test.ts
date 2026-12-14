import { describe, expect, it } from "vitest";
import { UploadConfig } from "@/models/PackageTypeAdmin";
import { SUBMISSION_SORT_ORDER } from "@/models/Submission";
import { getReportUploadLayout } from "./reportUploadLayout";

const config: UploadConfig = {
  sections: [
    {
      role: "main",
      label: "Upload Compliance Report",
      folder: "compliance_reports",
      description: "Must be a PDF.\nNo password.",
      accepted_file_types: ["pdf", "docx"],
      max_file_size_mb: 100,
    },
    {
      role: "supporting",
      label: "Upload Appendices",
      folder: "compliance_appendices",
    },
  ],
};

describe("getReportUploadLayout without a config", () => {
  it.each([null, undefined])("uses the built-in report values for %s", (empty) => {
    const layout = getReportUploadLayout(empty, "Compliance Self-Report");

    expect(layout.primary).toEqual({
      destination: expect.objectContaining({
        value: "reports",
        sortOrder: SUBMISSION_SORT_ORDER.MAIN_DOCUMENT,
      }),
      heading: "Upload Report",
      description: "Must be unlocked PDF document (i.e., not password protected).",
      acceptedFileTypes: ["pdf"],
      maxFileSizeMb: 500,
    });
    expect(layout.supporting).toEqual({
      destination: expect.objectContaining({
        value: "report_supporting_documents",
        sortOrder: SUBMISSION_SORT_ORDER.SUPPORTING_DOCUMENT,
      }),
      heading: "Upload Supporting Documents",
      description: "e.g. appendices, data tables",
      acceptedFileTypes: ["pdf", "doc", "docx", "xls", "xlsx"],
      maxFileSizeMb: 500,
    });
  });

  it("labels a notification report Upload Notification", () => {
    expect(getReportUploadLayout(null, "Compliance Notification").primary.heading).toBe(
      "Upload Notification",
    );
    expect(
      getReportUploadLayout(null, "Project Status Notification").primary.heading,
    ).toBe("Upload Notification");
  });
});

describe("getReportUploadLayout with a config", () => {
  const layout = getReportUploadLayout(config, "Compliance Self-Report");

  it("stores documents in the configured folders with the role's sort order", () => {
    expect(layout.primary.destination).toMatchObject({
      value: "compliance_reports",
      sortOrder: SUBMISSION_SORT_ORDER.MAIN_DOCUMENT,
    });
    expect(layout.supporting.destination).toMatchObject({
      value: "compliance_appendices",
      sortOrder: SUBMISSION_SORT_ORDER.SUPPORTING_DOCUMENT,
    });
  });

  it("uses the configured label as typed for a regular report", () => {
    expect(layout.primary.heading).toBe("Upload Compliance Report");
    expect(layout.supporting.heading).toBe("Upload Appendices");
  });

  it("uses the configured description, with its line breaks", () => {
    expect(layout.primary.description).toBe("Must be a PDF.\nNo password.");
  });

  it("falls back to the built-in description when the section has none", () => {
    expect(layout.supporting.description).toBe("e.g. appendices, data tables");
  });

  it("uses the configured file types and size", () => {
    expect(layout.primary.acceptedFileTypes).toEqual(["pdf", "docx"]);
    expect(layout.primary.maxFileSizeMb).toBe(100);
  });

  it("falls back to the built-in file types and size when the section sets none", () => {
    expect(layout.supporting.acceptedFileTypes).toEqual([
      "pdf",
      "doc",
      "docx",
      "xls",
      "xlsx",
    ]);
    expect(layout.supporting.maxFileSizeMb).toBe(500);
  });

  it("keeps Upload Notification for a notification report despite the configured label", () => {
    const notification = getReportUploadLayout(config, "Compliance Notification");

    expect(notification.primary.heading).toBe("Upload Notification");
    expect(notification.primary.destination.value).toBe("compliance_reports");
  });

  it("uses the built-in supporting section when the config has none", () => {
    const mainOnly = getReportUploadLayout(
      { sections: [config.sections[0]] },
      "Compliance Self-Report",
    );

    expect(mainOnly.primary.destination.value).toBe("compliance_reports");
    expect(mainOnly.supporting.destination.value).toBe("report_supporting_documents");
  });

  it("uses the first section of each role", () => {
    const many = getReportUploadLayout(
      {
        sections: [
          { role: "main", label: "First main", folder: "first_main" },
          { role: "main", label: "Second main", folder: "second_main" },
          { role: "supporting", label: "First support", folder: "first_support" },
          { role: "supporting", label: "Second support", folder: "second_support" },
        ],
      },
      null,
    );

    expect(many.primary.destination.value).toBe("first_main");
    expect(many.supporting.destination.value).toBe("first_support");
  });
});
