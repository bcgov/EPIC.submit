import { describe, expect, it } from "vitest";
import { UploadConfig } from "@/models/PackageTypeAdmin";
import { SUBMISSION_SORT_ORDER } from "@/models/Submission";
import {
  buildUploadSchema,
  buildUploadSections,
  getCompletionStatus,
  hasUploadSections,
} from "./configuredUpload";

const sampleConfig: UploadConfig = {
  kind: "document_upload",
  title: "Document(s) Upload",
  sections: [
    {
      role: "main",
      label: "Upload Engagement Plan",
      folder: "engagement_plans",
      description:
        "Must be unlocked PDF document (i.e., not password protected).\nAny proposed changes must be in tracked changes.",
      max_file_size_mb: 499,
      accepted_file_types: ["pdf", "doc", "docx", "xls", "xlsx"],
    },
    {
      role: "supporting",
      label: "Upload Supporting Documents for the Engagement Plan",
      folder: "engagement_plan_supporting_documents",
      description: "Must be unlocked PDF document (i.e., not password protected).",
      max_file_size_mb: 500,
      accepted_file_types: ["pdf", "doc", "docx", "xls", "xlsx"],
    },
  ],
};

describe("hasUploadSections", () => {
  it("is true for a config with sections", () => {
    expect(hasUploadSections(sampleConfig)).toBe(true);
  });

  it.each([null, undefined, { sections: [] }])("is false for %j", (config) => {
    expect(hasUploadSections(config as UploadConfig | null | undefined)).toBe(false);
  });
});

describe("buildUploadSections", () => {
  const sections = buildUploadSections(sampleConfig);

  it("uses the folder as the section name and destination", () => {
    expect(sections.map((section) => section.name)).toEqual([
      "engagement_plans",
      "engagement_plan_supporting_documents",
    ]);
    expect(sections[0].destination.value).toBe("engagement_plans");
  });

  it("maps the role to the document sort order", () => {
    expect(sections[0].destination.sortOrder).toBe(SUBMISSION_SORT_ORDER.MAIN_DOCUMENT);
    expect(sections[1].destination.sortOrder).toBe(
      SUBMISSION_SORT_ORDER.SUPPORTING_DOCUMENT,
    );
  });

  it("shows the label exactly as typed and keeps the multi-line description", () => {
    expect(sections[0].heading).toBe("Upload Engagement Plan");
    expect(sections[0].description).toContain("\nAny proposed changes");
  });

  it("carries the size and file type limits of each section", () => {
    expect(sections[0].maxFileSizeMb).toBe(499);
    expect(sections[1].maxFileSizeMb).toBe(500);
    expect(sections[0].acceptedFileTypes).toEqual(["pdf", "doc", "docx", "xls", "xlsx"]);
  });

  it("turns off the built-in helper text", () => {
    expect(sections.every((section) => section.showDefaultHelperText === false)).toBe(true);
  });

  it("derives the folder from the label when none is saved", () => {
    const [section] = buildUploadSections({
      sections: [{ role: "main", label: "Detailed Project Description" }],
    });
    expect(section.name).toBe("detailed_project_description");
  });

  it("leaves optional values unset when the config omits them", () => {
    const [section] = buildUploadSections({
      sections: [{ role: "main", label: "Plan", folder: "plan", accepted_file_types: [] }],
    });
    expect(section.acceptedFileTypes).toBeUndefined();
    expect(section.maxFileSizeMb).toBeUndefined();
    expect(section.tableHeader).toBeUndefined();
  });
});

describe("buildUploadSchema", () => {
  it("accepts empty sections so saving is never blocked", async () => {
    const schema = buildUploadSchema(buildUploadSections(sampleConfig));
    await expect(schema.validate({})).resolves.toBeDefined();
  });
});

describe("getCompletionStatus", () => {
  it("completes the item when a main section has a file", () => {
    expect(
      getCompletionStatus({ engagement_plans: ["plan.pdf"] }, sampleConfig, "NEW"),
    ).toBe("COMPLETED");
  });

  it("keeps the current status when only a supporting section has a file", () => {
    expect(
      getCompletionStatus(
        { engagement_plan_supporting_documents: ["notes.pdf"] },
        sampleConfig,
        "NEW",
      ),
    ).toBe("NEW");
  });

  it("keeps the current status when there are no files", () => {
    expect(getCompletionStatus({}, sampleConfig, "PARTIALLY_COMPLETED")).toBe(
      "PARTIALLY_COMPLETED",
    );
  });

  it("drops a completed item to partially completed when the main file is gone", () => {
    expect(getCompletionStatus({ engagement_plans: [] }, sampleConfig, "COMPLETED")).toBe(
      "PARTIALLY_COMPLETED",
    );
  });

  it("completes when any one of several main sections has a file", () => {
    const config: UploadConfig = {
      sections: [
        { role: "main", label: "First", folder: "first" },
        { role: "main", label: "Second", folder: "second" },
      ],
    };
    expect(getCompletionStatus({ second: ["b.pdf"] }, config, "NEW")).toBe("COMPLETED");
  });
});
