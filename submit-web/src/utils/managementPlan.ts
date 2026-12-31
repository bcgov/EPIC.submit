import { MANAGEMENT_PLAN_RELATED_TYPES, SubmissionPackage } from "@/models/Package";

export const isProvidedPlan = (
  submissionPackage?: Pick<SubmissionPackage, "type" | "meta">,
) =>
  !!submissionPackage?.type &&
  MANAGEMENT_PLAN_RELATED_TYPES.includes(submissionPackage.type.name) &&
  submissionPackage.meta?.main_condition?.condition_attributes
    ?.submitted_to_eao_for === "Provide";
