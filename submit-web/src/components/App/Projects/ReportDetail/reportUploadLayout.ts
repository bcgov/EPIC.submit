import { S3_FOLDER, UploadDestination } from "@/models/documentUploadConfig";
import { UploadConfig, UploadSection } from "@/models/PackageTypeAdmin";
import { DEFAULT_MAX_FILE_SIZE_MB } from "@/utils/constants";
import { buildUploadSections } from "@/components/App/DocumentUpload/configuredUpload";
import {
  getPrimaryUploadLabel,
  NOTIFICATION_REPORT_TYPES,
  PRIMARY_ACCEPTED_FILE_TYPES,
  PRIMARY_UPLOAD_CRITERIA,
  PRIMARY_UPLOAD_LABEL_REPORT,
  SUPPORTING_ACCEPTED_FILE_TYPES,
  SUPPORTING_UPLOAD_DESCRIPTION,
} from "./reportUpload";

export const SUPPORTING_UPLOAD_LABEL = "Upload Supporting Documents";

export type ReportUploadSectionLayout = {
  /** Where the section's documents are stored, including their main or supporting sort order. */
  destination: UploadDestination;
  heading: string;
  description: string;
  acceptedFileTypes: string[];
  maxFileSizeMb: number;
};

export type ReportUploadLayout = {
  primary: ReportUploadSectionLayout;
  supporting: ReportUploadSectionLayout;
};

const isNotificationReport = (reportType?: string | null) =>
  Boolean(reportType && NOTIFICATION_REPORT_TYPES.includes(reportType));

const configuredSection = (
  config: UploadConfig | null | undefined,
  role: UploadSection["role"],
): UploadSection | undefined =>
  config?.sections?.find((section) => section.role === role);

const fromConfig = (
  section: UploadSection,
  fallback: ReportUploadSectionLayout,
): ReportUploadSectionLayout => {
  const [built] = buildUploadSections({ sections: [section] });
  return {
    destination: built.destination,
    heading: built.heading ?? fallback.heading,
    description: built.description ?? fallback.description,
    acceptedFileTypes: built.acceptedFileTypes ?? fallback.acceptedFileTypes,
    maxFileSizeMb: built.maxFileSizeMb ?? fallback.maxFileSizeMb,
  };
};

/**
 * The upload sections of the report add-document pages.
 *
 * A saved upload configuration supplies the folders, labels, descriptions, file types and size
 * limits: the first main section is the report upload and the first supporting section is the
 * supporting upload. A missing config, or a missing section, falls back to the built-in values
 * in `reportUpload.ts`. Notification reports always use the "Upload Notification" heading.
 */
export const getReportUploadLayout = (
  config: UploadConfig | null | undefined,
  reportType?: string | null,
): ReportUploadLayout => {
  const primaryFallback: ReportUploadSectionLayout = {
    destination: S3_FOLDER.REPORTS,
    heading: PRIMARY_UPLOAD_LABEL_REPORT,
    description: PRIMARY_UPLOAD_CRITERIA,
    acceptedFileTypes: PRIMARY_ACCEPTED_FILE_TYPES,
    maxFileSizeMb: DEFAULT_MAX_FILE_SIZE_MB,
  };
  const supportingFallback: ReportUploadSectionLayout = {
    destination: S3_FOLDER.REPORT_SUPPORTING_DOCUMENTS,
    heading: SUPPORTING_UPLOAD_LABEL,
    description: SUPPORTING_UPLOAD_DESCRIPTION,
    acceptedFileTypes: SUPPORTING_ACCEPTED_FILE_TYPES,
    maxFileSizeMb: DEFAULT_MAX_FILE_SIZE_MB,
  };

  const primarySection = configuredSection(config, "main");
  const supportingSection = configuredSection(config, "supporting");

  const primary = primarySection
    ? fromConfig(primarySection, primaryFallback)
    : primaryFallback;
  const supporting = supportingSection
    ? fromConfig(supportingSection, supportingFallback)
    : supportingFallback;

  return {
    primary: isNotificationReport(reportType)
      ? { ...primary, heading: getPrimaryUploadLabel(reportType) }
      : primary,
    supporting,
  };
};
