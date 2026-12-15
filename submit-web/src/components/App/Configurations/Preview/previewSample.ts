import {
  MANAGEMENT_PLAN_RELATED_TYPES,
  SubmissionPackage,
  SubmissionPackageApprovalType,
  SubmissionPackageType,
} from "@/models/Package";
import { AccountProjectWork } from "@/models/Project";
import { AdminItemType, UploadConfig } from "@/models/PackageTypeAdmin";
import { BUILT_IN_UPLOAD_LAYOUTS } from "../PackageTypes/builtInUploadLayouts";

/** Placeholder project, proponent and work shown in every preview. */
export const SAMPLE_PROJECT_NAME = "Copper Mine";
export const SAMPLE_PROPONENT_NAME = "Mineral Mines Ltd";
export const SAMPLE_WORK_TITLE = "Copper Mine Assessment";
export const SAMPLE_UPLOADER = "Smith, Jane";
export const SAMPLE_VERSION = "1";
/** Phase of the sample work where a preview has no phase range of its own. */
export const SAMPLE_PHASE_NAME = "Readiness Decision";

export type SamplePackageInput = {
  /** System name of the package type, which decides built-in behaviour. */
  typeName: string;
  /** Title shown to proponents and holders, also the name of new packages. */
  title: string;
  phaseLabel?: string | null;
  /** Start phase name; empty for package types without a phase range. */
  phaseName?: string | null;
  approvalType?: string | null;
};

const isApprovalType = (value?: string | null): value is SubmissionPackageApprovalType =>
  Object.values(SubmissionPackageApprovalType).includes(value as SubmissionPackageApprovalType);

/**
 * A package as it looks right after it is created, for the shared title and status components.
 * Package type names are free text in configuration, so the name is passed through as is.
 */
export const buildSamplePackage = ({
  typeName,
  title,
  phaseLabel,
  phaseName,
  approvalType,
}: SamplePackageInput): SubmissionPackage => {
  const work = phaseName
    ? ({
        id: 0,
        work_id: 0,
        work: { title: SAMPLE_WORK_TITLE, current_phase: { name: phaseName }, phase_label: null },
      } as unknown as AccountProjectWork)
    : undefined;
  return {
    id: 0,
    name: title || typeName,
    status: ["NEW_SUBMISSION"],
    type_id: 0,
    type: {
      id: 0,
      name: typeName as SubmissionPackageType,
      title,
      versioning_enabled: false,
      mandatory: false,
      approval_type: isApprovalType(approvalType) ? approvalType : undefined,
      phase_label: phaseLabel ?? null,
    },
    items: [],
    account_project_id: 0,
    account_project_work: work,
    update_requests: [],
    all_update_requests: [],
    version: {
      id: 0,
      package_id: 0,
      version: 1,
      original_package_id: 0,
      is_approved: false,
      is_enforceable: false,
      is_latest: true,
    },
  };
};

export const isManagementPlanType = (typeName: string) =>
  MANAGEMENT_PLAN_RELATED_TYPES.includes(typeName as SubmissionPackageType);

/** The layout an item type uses: its saved one, or the built-in one coded in the application. */
export const layoutOf = (itemType: Pick<AdminItemType, "name" | "upload_config">): UploadConfig | null =>
  itemType.upload_config ?? BUILT_IN_UPLOAD_LAYOUTS[itemType.name] ?? null;

/** File names for the sample documents of an item: one per upload section. */
export const sampleDocumentNames = (itemType: Pick<AdminItemType, "name" | "upload_config">): string[] => {
  const sections = layoutOf(itemType)?.sections ?? [];
  if (!sections.length) return [`${itemType.name}.pdf`];
  return sections.map((section) => `${section.label || itemType.name}.pdf`);
};
