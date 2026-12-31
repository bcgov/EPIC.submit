import { z } from "zod";
import { Condition } from "./Condition";
import { SubmissionPackage, SubmissionPackageType } from "./Package";

export const planSelectionSchema = z.object({
  type: z.enum([
    SubmissionPackageType.MANAGEMENT_PLAN,
    SubmissionPackageType.IEM,
  ]),
  // Links saved before condition numbers became text hold whole numbers.
  condition_number: z.union([z.string().min(1), z.number().int().transform(String)]),
  plan_name: z.string().min(1),
});

export type PlanSelection = z.infer<typeof planSelectionSchema>;
export type PlanRequirement = PlanSelection & { main_condition: Condition };

export type ManagementPlanGroup =
  | {
      group: "active" | "review_completed";
      count: number;
      rows: SubmissionPackage[];
    }
  | {
      group: "not_started";
      count: number;
      rows: PlanRequirement[];
      warnings?: string[];
      started_plans?: (PlanSelection & { package_id: number })[];
    }
  | { group: "not_started"; count: null; rows: null; error: string };

export const managementPlansTitle = "Management Plans & Related Documents";
