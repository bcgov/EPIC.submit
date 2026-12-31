import { AdminItemType, ItemTypeMethod, UploadConfig, UploadSection, UploadSectionRole } from "@/models/PackageTypeAdmin";
import { formatFileTypes, parseFileTypes } from "../PackageTypes/uploadConfigUtils";

export const ITEM_TYPES_PATH = "/staff/configurations/item-types";

export const METHOD_LABEL: Record<ItemTypeMethod, string> = {
  DOCUMENT_UPLOAD: "Document upload",
  FORM_SUBMISSION: "Form",
};

export const ROLE_OPTIONS: { value: UploadSectionRole; label: string }[] = [
  { value: "main", label: "Main document (required)" },
  { value: "supporting", label: "Supporting documents" },
];

/** A section while it is edited, with an id that stays the same as its label and folder change. */
export type EditorSection = UploadSection & { uid: number };
export type EditorConfig = Omit<UploadConfig, "sections"> & { sections: EditorSection[] };

let lastUid = 0;
export const withUid = (section: UploadSection): EditorSection => {
  lastUid += 1;
  return { ...section, uid: lastUid };
};

export const toEditorConfig = (config: UploadConfig): EditorConfig => ({
  ...config,
  sections: config.sections.map(withUid),
});

/** The raw text if it still matches the stored types, otherwise the formatted types. */
export const fileTypesText = (text: string | undefined, types?: string[]): string =>
  text !== undefined && formatFileTypes(parseFileTypes(text)) === formatFileTypes(types)
    ? text
    : formatFileTypes(types);

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Why the submission method cannot change, or undefined when it can. */
export const methodLockReason = (itemType: AdminItemType): string | undefined => {
  if (itemType.built_in_layout) return "Its submission method is built into the application.";
  const count = itemType.item_count ?? 0;
  if (count === 1) return "1 package contains this item type, so its method can't change.";
  if (count > 1) return `${count} packages contain this item type, so its method can't change.`;
  return undefined;
};

/** Package type names, with a count when the same title appears more than once. */
export const groupedUsage = (itemType: AdminItemType): string[] => {
  const counts = new Map<string, number>();
  itemType.package_types.forEach((usage) => {
    const title = usage.title || usage.name;
    counts.set(title, (counts.get(title) ?? 0) + 1);
  });
  return Array.from(counts, ([title, count]) => (count > 1 ? `${title} (${count})` : title));
};

/** Move focus to the first field marked invalid, or to the fallback (the error alert) when there is none. */
export const focusFirstInvalid = (container: HTMLElement | null, fallback: HTMLElement | null) => {
  const invalid = container?.querySelector<HTMLElement>('[aria-invalid="true"]');
  (invalid ?? fallback)?.focus();
};
