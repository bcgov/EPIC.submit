import * as yup from "yup";
import { UploadConfig, UploadSection } from "@/models/PackageTypeAdmin";
import { SUBMISSION_SORT_ORDER, SubmissionItemStatus } from "@/models/Submission";
import { UploadSectionConfig } from "@/components/App/DocumentUpload/GenericDocumentUploadSection";
import { resolveFolder } from "@/components/App/Configurations/PackageTypes/uploadConfigUtils";

export const DEFAULT_CONFIGURED_UPLOAD_TITLE = "Document(s) Upload";

/** Whether a configured layout has at least one section to render. */
export const hasUploadSections = (
  config: UploadConfig | null | undefined,
): config is UploadConfig => Boolean(config?.sections?.length);

/**
 * Turn a saved upload layout into the section props of the generic upload components.
 * The folder doubles as the section name and the form field name, and the label is shown as typed.
 */
export const buildUploadSections = (
  config: UploadConfig,
): UploadSectionConfig[] =>
  config.sections.map((section: UploadSection) => {
    const folder = resolveFolder(section);
    return {
      name: folder,
      label: section.label,
      heading: section.label,
      tableHeader: section.table_header?.trim() || undefined,
      destination: {
        value: folder,
        label: section.label,
        sortOrder:
          section.role === "main"
            ? SUBMISSION_SORT_ORDER.MAIN_DOCUMENT
            : SUBMISSION_SORT_ORDER.SUPPORTING_DOCUMENT,
      },
      description: section.description?.trim() || undefined,
      acceptedFileTypes: section.accepted_file_types?.length
        ? section.accepted_file_types
        : undefined,
      maxFiles: section.max_files,
      maxFilesErrorMessage: section.max_files_message?.trim() || undefined,
      maxFileSizeMb: section.max_file_size_mb,
      showDefaultHelperText: false,
    };
  });

/** Optional file lists per section; saving is never blocked by a missing file. */
export const buildUploadSchema = (sections: UploadSectionConfig[]) =>
  yup.object().shape(
    Object.fromEntries(
      sections.map((section) => [section.name, yup.array().of(yup.string())]),
    ),
  );

export type ConfiguredUploadForm = Record<string, (string | undefined)[] | undefined>;

/**
 * Item status to save: COMPLETED when a main section holds a file. Without one the item keeps its
 * status, except that COMPLETED drops to PARTIALLY_COMPLETED.
 */
export const getCompletionStatus = (
  formData: ConfiguredUploadForm,
  config: UploadConfig,
  currentStatus?: SubmissionItemStatus,
): SubmissionItemStatus | undefined => {
  const hasMainFile = config.sections.some(
    (section) =>
      section.role === "main" &&
      (formData[resolveFolder(section)]?.length ?? 0) > 0,
  );
  if (hasMainFile) return "COMPLETED";
  return currentStatus === "COMPLETED" ? "PARTIALLY_COMPLETED" : currentStatus;
};
