import { PackageTypePhase } from "./Package";

export type UploadSectionRole = "main" | "supporting";

/** An upload section; its folder identifies it. */
export interface UploadSection {
  role: UploadSectionRole;
  label: string;
  table_header?: string;
  description?: string;
  folder?: string;
  /** Accepted file extensions without a dot (e.g. pdf). Empty or missing means the platform default. */
  accepted_file_types?: string[];
  /** Maximum size of one uploaded file in MB. Missing means the platform default. */
  max_file_size_mb?: number;
  /** Maximum number of files the section accepts. Missing means no limit. */
  max_files?: number;
  /** Message shown when more files than `max_files` are added. */
  max_files_message?: string;
}

export interface UploadConfig {
  kind?: "document_upload";
  title?: string;
  intro?: string;
  sections: UploadSection[];
}

export type ItemTypeMethod = "DOCUMENT_UPLOAD" | "FORM_SUBMISSION";

export interface UsedFolder {
  folder: string;
  count: number;
  role: UploadSectionRole | null;
}

export interface ItemTypeUsage {
  id: number;
  name: string;
  title: string | null;
}

/** An item type as returned by the configuration endpoints. */
export interface AdminItemType {
  id: number;
  name: string;
  submission_method: ItemTypeMethod;
  upload_config: UploadConfig | null;
  /** True when the layout is coded in the application and cannot be configured here. Absent means false. */
  built_in_layout?: boolean;
  package_types: ItemTypeUsage[];
  used_folders: UsedFolder[];
  /** Package items of this type. The submission method can only change while this is 0. */
  item_count?: number;
}

export interface PackageItemTypeEntry extends AdminItemType {
  is_required: boolean;
  sort_order: number | null;
  /** True when existing packages already contain this item type. */
  in_use: boolean;
}

export interface PackageTypeSummary {
  id: number;
  name: string;
  title: string | null;
  ea_act_name: string | null;
  work_type_name: string | null;
  /** Phases the package type can be submitted in, in workflow order. Empty for phase-less package types. */
  phases: PackageTypePhase[];
  phase_label: string | null;
  approval_type: string | null;
  versioning_enabled: boolean;
  mandatory: boolean;
  success_message: string | null;
  package_count: number;
  item_type_count: number;
}

export interface PackageTypeAdminDetail extends PackageTypeSummary {
  /** True when packages exist, which fixes the approval type, versioning, phases and used item types. */
  locked: boolean;
  /** True for Management Plan and IEM, whose item types are coded in the application; only their order can change. */
  item_types_fixed?: boolean;
  item_types: PackageItemTypeEntry[];
  warnings?: string[];
}

export interface PhaseLookup {
  id: number;
  name: string;
  display_name: string | null;
  label: string;
  sort_order: number | null;
  enable_submit: boolean;
  /** Active works currently in this phase. */
  work_count: number;
  /** Package types mapped to this phase. */
  package_type_count: number;
}

/** A phase as listed on the Phases tab. */
export interface AdminPhase extends PhaseLookup {
  ea_act_name: string | null;
  work_type_name: string | null;
}

export interface WorkTypeLookup {
  name: string;
  phases: PhaseLookup[];
}

export interface EaActLookup {
  name: string;
  work_types: WorkTypeLookup[];
}

export interface PackageTypeLookups {
  ea_acts: EaActLookup[];
  item_types: AdminItemType[];
  approval_types: string[];
}

export interface ItemTypeLink {
  item_type_id: number;
  is_required: boolean;
}

export interface PackageTypeUpdatePayload {
  package_type_title?: string;
  phase_label?: string | null;
  mandatory?: boolean;
  approval_type?: string | null;
  versioning_enabled?: boolean;
  success_message?: string | null;
  ea_act_name?: string;
  work_type_name?: string;
  /** Names of every phase the package type can be submitted in. */
  phase_names?: string[];
  item_types?: ItemTypeLink[];
}

/** Payload of the create (upsert) endpoint; phases and item types are identified by name and id. */
export interface PackageTypeCreatePayload {
  package_type_name: string;
  package_type_title: string;
  ea_act_name: string;
  work_type_name: string;
  /** Names of every phase the package type can be submitted in; the earliest is the start and the latest the end. */
  phase_names: string[];
  phase_label?: string | null;
  mandatory: boolean;
  approval_type?: string | null;
  versioning_enabled: boolean;
  success_message?: string | null;
  item_types: { id: number; is_required: boolean }[];
}

export interface ItemTypeCreatePayload {
  name: string;
  submission_method: ItemTypeMethod;
  upload_config?: UploadConfig | null;
}

export interface ItemTypeUpdatePayload {
  /** Allowed only while no package contains the item type. */
  submission_method?: ItemTypeMethod;
  /** Omit to keep the current layout; switching to a form clears it. */
  upload_config?: UploadConfig | null;
}

export const PACKAGE_TYPE_EXPORT_FORMAT = "epic-submit.package-type";
export const PACKAGE_TYPE_EXPORT_VERSION = 2;
/** Versions this environment can import. Version 1 listed a start phase and an end phase. */
export const PACKAGE_TYPE_SUPPORTED_EXPORT_VERSIONS = [1, 2];

/** The phases of a package type by name: a version 2 list, or the start and end of a version 1 file. */
export interface PackageTypePhaseRange {
  ea_act_name: string;
  work_type_name: string;
  /** Every phase in workflow order (version 2). */
  phase_names?: string[];
  /** Version 1 files only. */
  start_phase_name?: string;
  /** Version 1 files only. */
  end_phase_name?: string | null;
}

/** A package type configuration identified by names only, for import in another environment. */
export interface PackageTypeExport {
  format: typeof PACKAGE_TYPE_EXPORT_FORMAT;
  version: number;
  package_type: {
    name: string;
    title: string;
    phase_label: string | null;
    approval_type: string | null;
    versioning_enabled: boolean;
    mandatory: boolean;
    success_message: string | null;
    phase_range: PackageTypePhaseRange | null;
    item_types: {
      name: string;
      submission_method: ItemTypeMethod;
      is_required: boolean;
      upload_config: UploadConfig | null;
    }[];
  };
}

export type ImportItemTypeAction =
  | "created"
  | "unchanged"
  | "layout_updated"
  | "layout_kept"
  | "method_changed";

export interface PackageTypeImportResult {
  action: "created" | "updated" | "unchanged";
  dry_run: boolean;
  package_type: {
    /** Null on a dry run. */
    id: number | null;
    name: string;
    title: string;
    phase_range: PackageTypeExport["package_type"]["phase_range"];
  };
  changes: string[];
  item_types: { name: string; action: ImportItemTypeAction }[];
  warnings: string[];
}