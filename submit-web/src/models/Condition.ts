/** Text such as "7" or "A7". Older package snapshots hold whole numbers. */
export type ConditionNumber = string | number;

export type Condition = {
  condition_attributes?: ConditionAttribute;
  condition_name: string | null;
  plan_name: string | null;
  condition_number: ConditionNumber | null;
  condition_text: string | null;
};

export type ConditionAttribute = {
  deliverable_name?: string[];
  milestone_related_to_plan_submission: string;
  parties_required_to_be_consulted: string[] | string;
  requires_consultation: string;
  requires_management_plan: string;
  requires_iem_terms_of_engagement: string;
  submitted_to_eao_for: string;
  time_associated_with_submission_milestone: string;
};
export type ConditionsLibraryResponse = {
  conditions: Condition[];
};

/** Older condition snapshots store consultation parties as a comma-separated string. */
export function getConsultationParties(
  value?: string[] | string | null,
): string[] {
  const parties = typeof value === "string" ? value.split(",") : (value ?? []);
  return parties.map((party) => party.trim()).filter(Boolean);
}
