import { describe, it, expect } from "vitest";
import { UploadConfig, UploadSection } from "@/models/PackageTypeAdmin";
import {
  cleanUploadConfig,
  defaultUploadConfig,
  formatFileTypes,
  hasUploadConfigErrors,
  newSection,
  parseFileTypes,
  defaultTableHeader,
  resolveFolder,
  slugify,
  validateUploadConfig,
} from "./uploadConfigUtils";

const main = (overrides: Partial<UploadSection> = {}): UploadSection => ({
  role: "main",
  label: "Detailed Project Description",
  folder: "dpds",
  ...overrides,
});

const supporting = (overrides: Partial<UploadSection> = {}): UploadSection => ({
  role: "supporting",
  label: "Supporting Documents",
  folder: "dpd_supporting_documents",
  ...overrides,
});

describe("slugify", () => {
  it.each([
    ["Detailed Project Description", "detailed_project_description"],
    ["  Table of Responses!  ", "table_of_responses"],
    ["2024 Plan", "s_2024_plan"],
    ["???", "section"],
    ["", "section"],
  ])("turns %j into %j", (label, expected) => {
    expect(slugify(label)).toBe(expected);
  });

  it("caps the slug at 64 characters", () => {
    expect(slugify("a".repeat(200))).toHaveLength(64);
  });
});

describe("defaultTableHeader", () => {
  it("drops a leading Upload from the label", () => {
    expect(defaultTableHeader("Upload Engagement Plan")).toBe("Engagement Plan");
    expect(defaultTableHeader("upload  Plan")).toBe("Plan");
  });

  it("keeps a label that has no leading Upload", () => {
    expect(defaultTableHeader("Engagement Plan")).toBe("Engagement Plan");
    expect(defaultTableHeader("Uploaded Plans")).toBe("Uploaded Plans");
  });

  it("keeps the label when Upload is all there is", () => {
    expect(defaultTableHeader("Upload")).toBe("Upload");
  });
});

describe("resolveFolder", () => {
  it("prefers the explicit folder and falls back to the label slug", () => {
    expect(resolveFolder(main({ folder: " dpds " }))).toBe("dpds");
    expect(resolveFolder(main({ folder: "" }))).toBe("detailed_project_description");
  });
});

describe("defaultUploadConfig and newSection", () => {
  it("starts with a single main section named after the item type", () => {
    expect(defaultUploadConfig("Table of Responses")).toEqual({
      sections: [
        {
          role: "main",
          label: "Table of Responses",
          folder: "table_of_responses",
        },
      ],
    });
  });

  it("adds a blank section of the requested role", () => {
    expect(newSection("supporting")).toEqual({
      role: "supporting",
      label: "",
      description: "",
      table_header: "",
      folder: "",
    });
    expect(newSection("main").role).toBe("main");
  });
});

describe("validateUploadConfig", () => {
  it("accepts a valid layout", () => {
    const errors = validateUploadConfig({ sections: [main(), supporting()] });

    expect(hasUploadConfigErrors(errors)).toBe(false);
  });

  it("requires a main section and at least one section", () => {
    expect(validateUploadConfig({ sections: [supporting()] }).general).toContain(
      "At least one section must be the main document.",
    );
    expect(validateUploadConfig({ sections: [] }).general).toContain("Add at least one section.");
  });

  it("limits the number of sections", () => {
    const sections = Array.from({ length: 7 }, (_, index) =>
      main({ label: `L${index}`, folder: `f${index}`, role: index ? "supporting" : "main" }),
    );

    expect(validateUploadConfig({ sections }).general).toContain("Use at most 6 sections.");
  });

  it("reports required, markup and length errors per section", () => {
    const errors = validateUploadConfig({
      sections: [main({ label: "", description: "<b>x</b>", table_header: "h".repeat(300) })],
    });

    expect(errors.sections[0]).toEqual({
      label: "Required.",
      description: "Use plain text without < or >.",
      table_header: "Use 255 characters or fewer.",
    });
  });

  it("flags duplicate folders", () => {
    const errors = validateUploadConfig({
      sections: [main(), supporting({ folder: "dpds" })],
    });

    expect(errors.sections[0].folder).toBe("Folders must be unique.");
    expect(errors.sections[1].folder).toBe("Folders must be unique.");
  });

  it("flags reserved and malformed folders", () => {
    const errors = validateUploadConfig({
      sections: [main({ folder: "submissions" }), supporting({ folder: "Bad Folder" })],
    });

    expect(errors.sections[0].folder).toBe('"submissions" is reserved by the platform.');
    expect(errors.sections[1].folder).toMatch(/lowercase letters/);
  });

  it.each(["reports", "report_supporting_documents"])("allows the report folder %s", (folder) => {
    const errors = validateUploadConfig({ sections: [main({ folder })] });

    expect(errors.sections[0]?.folder).toBeUndefined();
  });

  it("flags a reserved folder derived from the label", () => {
    const errors = validateUploadConfig({ sections: [main({ label: "Submissions", folder: "" })] });

    expect(errors.sections[0].folder).toBe('"submissions" is reserved by the platform.');
  });

  it("validates the title and intro", () => {
    const errors = validateUploadConfig({
      title: "<x>",
      intro: "i".repeat(5001),
      sections: [main()],
    });

    expect(errors.title).toBe("Use plain text without < or >.");
    expect(errors.intro).toBe("Use 5000 characters or fewer, formatting included.");
  });

  it("allows markup in the intro, which is rich text", () => {
    const errors = validateUploadConfig({
      intro: '<p>See the <a href="https://example.com">guide</a>.</p>',
      sections: [main()],
    });
    expect(errors.intro).toBeUndefined();
  });
  it("requires a section for every folder that holds documents", () => {
    const errors = validateUploadConfig({ sections: [main({ folder: "other" })] }, [
      { folder: "ipds", count: 3, role: "main" },
    ]);

    expect(errors.general).toEqual([
      'Documents already exist in "ipds", so a section must keep that folder.',
    ]);
  });

  it("does not let a used folder change role", () => {
    const errors = validateUploadConfig(
      { sections: [main({ folder: "new_main" }), supporting({ folder: "ipds" })] },
      [{ folder: "ipds", count: 3, role: "main" }],
    );

    expect(errors.general).toEqual([
      'The folder "ipds" holds main documents, so its role cannot change.',
    ]);
  });

  it("ignores the role of a folder with mixed priorities", () => {
    const errors = validateUploadConfig(
      { sections: [main({ folder: "docs" })] },
      [{ folder: "docs", count: 2, role: null }],
    );

    expect(hasUploadConfigErrors(errors)).toBe(false);
  });
});

describe("cleanUploadConfig", () => {
  it("trims values, resolves folders and drops empty optional fields", () => {
    const config: UploadConfig = {
      title: "  ",
      intro: " <p>Intro</p> ",

      sections: [
        { role: "main", label: " Main ", description: "", table_header: " Head ", folder: "" },
      ],
    };

    expect(cleanUploadConfig(config)).toEqual({
      kind: "document_upload",
      intro: "<p>Intro</p>",
      sections: [
        { role: "main", label: "Main", table_header: "Head", folder: "main" },
      ],
    });
  });
});

describe("file rules", () => {
  it("parses free text into unique lowercase extensions without dots", () => {
    expect(parseFileTypes(".PDF, docx; pdf  xlsx")).toEqual(["pdf", "docx", "xlsx"]);
    expect(parseFileTypes("  ")).toEqual([]);
    expect(formatFileTypes(["pdf", "docx"])).toBe("pdf, docx");
    expect(formatFileTypes(undefined)).toBe("");
  });

  it("accepts valid file types and size", () => {
    const errors = validateUploadConfig({
      sections: [main({ accepted_file_types: ["pdf"], max_file_size_mb: 500 })],
    });

    expect(hasUploadConfigErrors(errors)).toBe(false);
  });

  it("rejects invalid extensions", () => {
    const errors = validateUploadConfig({ sections: [main({ accepted_file_types: ["p@f"] })] });

    expect(errors.sections[0].accepted_file_types).toMatch(/letters and digits/);
  });

  it("rejects more than 20 file types", () => {
    const types = Array.from({ length: 21 }, (_, index) => `t${index}`);
    const errors = validateUploadConfig({ sections: [main({ accepted_file_types: types })] });

    expect(errors.sections[0].accepted_file_types).toMatch(/at most 20/);
  });

  it.each([0, 501, 1.5, -3])("rejects a max file size of %s", (size) => {
    const errors = validateUploadConfig({ sections: [main({ max_file_size_mb: size })] });

    expect(errors.sections[0].max_file_size_mb).toMatch(/whole number/);
  });

  it("keeps the file rules when cleaning and drops them when empty", () => {
    const cleaned = cleanUploadConfig({
      sections: [
        main({ accepted_file_types: ["pdf"], max_file_size_mb: 500 }),
        supporting({ accepted_file_types: [], max_file_size_mb: undefined }),
      ],
    });

    expect(cleaned.sections[0]).toMatchObject({ accepted_file_types: ["pdf"], max_file_size_mb: 500 });
    expect(cleaned.sections[1]).not.toHaveProperty("accepted_file_types");
    expect(cleaned.sections[1]).not.toHaveProperty("max_file_size_mb");
  });
});

describe("max files rules", () => {
  it("accepts a valid limit and message", () => {
    const errors = validateUploadConfig({
      sections: [main({ max_files: 1, max_files_message: "Only one plan per submission." })],
    });

    expect(hasUploadConfigErrors(errors)).toBe(false);
  });

  it.each([0, 21, 1.5, -1])("rejects a max files value of %s", (count) => {
    const errors = validateUploadConfig({ sections: [main({ max_files: count })] });

    expect(errors.sections[0].max_files).toMatch(/whole number from 1 to 20/);
  });

  it("rejects markup in the message", () => {
    const errors = validateUploadConfig({ sections: [main({ max_files_message: "<b>one</b>" })] });

    expect(errors.sections[0].max_files_message).toMatch(/plain text/);
  });

  it("keeps the rules when cleaning and drops blank ones", () => {
    const cleaned = cleanUploadConfig({
      sections: [
        main({ max_files: 1, max_files_message: " One only. " }),
        supporting({ max_files: undefined, max_files_message: "  " }),
      ],
    });

    expect(cleaned.sections[0]).toMatchObject({ max_files: 1, max_files_message: "One only." });
    expect(cleaned.sections[1]).not.toHaveProperty("max_files");
    expect(cleaned.sections[1]).not.toHaveProperty("max_files_message");
  });
});

describe("cleanUploadConfig intro", () => {
  it.each(["", "   ", "<p></p>", "<p><br></p>"])("drops a blank intro %j", (intro) => {
    const cleaned = cleanUploadConfig({ intro, sections: [main()] });

    expect(cleaned).not.toHaveProperty("intro");
  });
});