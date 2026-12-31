import type { ManagementPlanGroup } from "./ManagementPlan";
import { SubmissionPackage } from "./Package";
import { Proponent } from "./Proponent";
import { TrackWork } from "./TrackWork";

export type Project = {
  id: number;
  name: string;
  proponent_id: number;
  proponent?: Proponent;
  works?: TrackWork[];
  ea_certificate?: string;
  epic_guid: string;
  has_approved_condition?: boolean;
  is_eligible?: boolean;
};

export const getProjectProponentId = (project: Project): number => {
  return project.proponent_id ?? 0;
};

export type AccountProjectWork = {
  id: number;
  work_id: number;
  work: TrackWork;
  has_archived_packages?: boolean;
  archived_phase_sort_orders?: number[];
};

export type AccountProject = {
  id: number;
  project_id: number;
  account_id: number;
  project: Project;
  packages: SubmissionPackage[];
  can_view_other_reports?: boolean;
  show_other_reports_row?: boolean;
  management_plan_groups?: ManagementPlanGroup[];
  account_project_works?: AccountProjectWork[];
};

export const createDefaultAccountProject = (): AccountProject => ({
  id: 0,
  project_id: 0,
  account_id: 0,
  project: {
    id: 0,
    name: "",
    proponent_id: 0,
    proponent: undefined,
    epic_guid: "",
  },
  packages: [],
});
