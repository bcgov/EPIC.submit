import {
  UploadConfig,
  UploadSection,
  UploadSectionRole,
  UsedFolder,
} from "@/models/PackageTypeAdmin";
import { INTRO_MAX_LENGTH, isBlankRichText } from "@/components/App/DocumentUpload/introHtml";

export const SLUG_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
export const MAX_SECTIONS = 6;
export const MAX_FILE_TYPES = 20;
export const MAX_FILE_SIZE_MB_LIMIT = 500;
export const MAX_FILES_LIMIT = 20;
const EXTENSION_PATTERN = /^[a-z0-9]{1,10}$/;

/** Folders that already carry behaviour in the platform; the API rejects them too. */
export const RESERVED_FOLDERS: readonly string[] = [
  "submissions",
  "internal_staff_documents",
];

const MARKUP = /[<>]/;

/** Lowercase underscore slug that starts with a letter, matching the API's derivation. */
export const slugify = (value: string): string => {
  const slug = (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64)
    .replace(/^_+|_+$/g, "");
  if (!slug) return "section";
  return /^[a-z]/.test(slug) ? slug : `s_${slug}`.slice(0, 64);
};

/** The folder a section stores documents in: the explicit one or a slug of its label. */
/**
 * Table header used when none is set: the label without a leading "Upload", since labels
 * double as the section heading ("Upload Engagement Plan") but the table names the document.
 */
export const defaultTableHeader = (label: string): string => label.replace(/^\s*upload\s+/i, "").trim() || label;

export const resolveFolder = (section: UploadSection): string =>
  section.folder?.trim() || slugify(section.label);

/** A single main section titled after the item type, used when starting a new layout. */
export const defaultUploadConfig = (itemTypeName: string): UploadConfig => ({
  sections: [
    {
      role: "main",
      label: itemTypeName,
      folder: slugify(itemTypeName),
    },
  ],
});

/** A blank section of the given role. */
export const newSection = (role: UploadSectionRole): UploadSection => ({
  role,
  label: "",
  description: "",
  table_header: "",
  folder: "",
});

type SectionField =
  | "label"
  | "table_header"
  | "description"
  | "folder"
  | "accepted_file_types"
  | "max_file_size_mb"
  | "max_files"
  | "max_files_message";

/** Split free text like ".PDF, docx" into unique lowercase extensions without dots. */
export const parseFileTypes = (text: string): string[] => {
  const types = text
    .split(/[\s,;]+/)
    .map((item) => item.replace(/^\./, "").toLowerCase())
    .filter(Boolean);
  return Array.from(new Set(types));
};

export const formatFileTypes = (types?: string[]): string => (types ?? []).join(", ");

export type UploadConfigErrors = {
  general: string[];
  title?: string;
  intro?: string;
  sections: Record<number, Partial<Record<SectionField, string>>>;
};

export const hasUploadConfigErrors = (errors: UploadConfigErrors): boolean =>
  errors.general.length > 0 ||
  Boolean(errors.title) ||
  Boolean(errors.intro) ||
  Object.values(errors.sections).some((fields) => Object.keys(fields).length);

const textError = (
  value: string | undefined,
  max: number,
  required = false,
): string | undefined => {
  const text = value?.trim() ?? "";
  if (required && !text) return "Required.";
  if (text.length > max) return `Use ${max} characters or fewer.`;
  if (MARKUP.test(text)) return "Use plain text without < or >.";
  return undefined;
};

const validateSection = (
  section: UploadSection,
  folderCounts: Map<string, number>,
): Partial<Record<SectionField, string>> => {
  const errors: Partial<Record<SectionField, string>> = {};
  const label = textError(section.label, 255, true);
  if (label) errors.label = label;
  const header = textError(section.table_header, 255);
  if (header) errors.table_header = header;
  const description = textError(section.description, 500);
  if (description) errors.description = description;


  const fileTypes = section.accepted_file_types ?? [];
  if (fileTypes.length > MAX_FILE_TYPES) {
    errors.accepted_file_types = `Use at most ${MAX_FILE_TYPES} file types.`;
  } else if (fileTypes.some((type) => !EXTENSION_PATTERN.test(type))) {
    errors.accepted_file_types = "Use letters and digits only, separated by commas (e.g. pdf, docx).";
  }
  const size = section.max_file_size_mb;
  if (size !== undefined && (!Number.isInteger(size) || size < 1 || size > MAX_FILE_SIZE_MB_LIMIT)) {
    errors.max_file_size_mb = `Enter a whole number from 1 to ${MAX_FILE_SIZE_MB_LIMIT}.`;
  }

  const count = section.max_files;
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > MAX_FILES_LIMIT)) {
    errors.max_files = `Enter a whole number from 1 to ${MAX_FILES_LIMIT}.`;
  }
  const countMessage = textError(section.max_files_message, 255);
  if (countMessage) errors.max_files_message = countMessage;

  const folder = resolveFolder(section);
  if (section.folder?.trim() && !SLUG_PATTERN.test(folder)) {
    errors.folder = "Use lowercase letters, digits and underscores, starting with a letter.";
  } else if (RESERVED_FOLDERS.includes(folder)) {
    errors.folder = `"${folder}" is reserved by the platform.`;
  } else if ((folderCounts.get(folder) ?? 0) > 1) {
    errors.folder = "Folders must be unique.";
  }
  return errors;
};

const countBy = (values: string[]) => {
  const counts = new Map<string, number>();
  values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
  return counts;
};

/**
 * Validate a layout the way the API does, and against folders that already hold documents
 * (those must keep a section with the same role).
 */
export const validateUploadConfig = (
  config: UploadConfig,
  usedFolders: UsedFolder[] = [],
): UploadConfigErrors => {
  const errors: UploadConfigErrors = { general: [], sections: {} };
  const title = textError(config.title, 255);
  if (title) errors.title = title;
  if ((config.intro ?? "").length > INTRO_MAX_LENGTH) {
    errors.intro = `Use ${INTRO_MAX_LENGTH} characters or fewer, formatting included.`;
  }

  const { sections } = config;
  if (sections.length < 1) errors.general.push("Add at least one section.");
  if (sections.length > MAX_SECTIONS) {
    errors.general.push(`Use at most ${MAX_SECTIONS} sections.`);
  }
  if (!sections.some((section) => section.role === "main")) {
    errors.general.push("At least one section must be the main document.");
  }

  const folderCounts = countBy(sections.map(resolveFolder));
  sections.forEach((section, index) => {
    const sectionErrors = validateSection(section, folderCounts);
    if (Object.keys(sectionErrors).length) errors.sections[index] = sectionErrors;
  });

  usedFolders.forEach((used) => {
    const match = sections.find((section) => resolveFolder(section) === used.folder);
    if (!match) {
      errors.general.push(
        `Documents already exist in "${used.folder}", so a section must keep that folder.`,
      );
    } else if (used.role && match.role !== used.role) {
      errors.general.push(
        `The folder "${used.folder}" holds ${used.role} documents, so its role cannot change.`,
      );
    }
  });
  return errors;
};

const blankToUndefined = (value: string | undefined) => {
  const text = value?.trim();
  return text ? text : undefined;
};

/** Trim values, resolve folders and drop empty optional fields, as the API will store them. */
export const cleanUploadConfig = (config: UploadConfig): UploadConfig => ({
  kind: "document_upload",
  ...(blankToUndefined(config.title) ? { title: blankToUndefined(config.title) } : {}),
  ...(isBlankRichText(config.intro) ? {} : { intro: config.intro?.trim() }),
  sections: config.sections.map((section) => ({
    role: section.role,
    label: section.label.trim(),
    ...(blankToUndefined(section.table_header)
      ? { table_header: blankToUndefined(section.table_header) }
      : {}),
    ...(blankToUndefined(section.description)
      ? { description: blankToUndefined(section.description) }
      : {}),
    folder: resolveFolder(section),
    ...(section.accepted_file_types?.length
      ? { accepted_file_types: section.accepted_file_types }
      : {}),
    ...(section.max_file_size_mb !== undefined
      ? { max_file_size_mb: section.max_file_size_mb }
      : {}),
    ...(section.max_files !== undefined ? { max_files: section.max_files } : {}),
    ...(blankToUndefined(section.max_files_message)
      ? { max_files_message: blankToUndefined(section.max_files_message) }
      : {}),
  })),
});
