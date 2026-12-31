import { useMemo } from "react";
import { Navigate, useParams } from "@tanstack/react-router";
import { SUBMISSION_TYPE } from "@/models/Submission";
import { useGetAccountProjectForStaff } from "@/hooks/api/useProjects";
import { booleanToString } from "@/utils";
import { getSubmissionItemForStaffQueryOptions } from "@/hooks/api/useItems";
import FormFieldSection from "./FormFieldSection";
import { getStaffSubmissionPackageQueryOptions } from "@/hooks/api/usePackages";
import { isProvidedPlan } from "@/utils/managementPlan";
import NotesSection from "@/components/App/SubmissionItem/NotesSection";
import ReviewSection from "./ReviewSection";
import { SubmissionFormContainer } from "@/components/App/SubmissionItem/SubmissionFormContainer";
import { useSuspenseQuery } from "@tanstack/react-query";

export const IEMStaffView = () => {
  const { projectId: accountProjectIdParam, submissionId: submissionItemId, submissionPackageId } =
    useParams({
      from: "/staff/_staffLayout/projects/$projectId/_projectLayout/submission-packages/$submissionPackageId/_submissionLayout/submissions/$submissionId",
    });

  const accountProjectId = Number(accountProjectIdParam);

  const { data: accountProject } = useGetAccountProjectForStaff({
    accountProjectId,
  });

  const { data: submissionItem } = useSuspenseQuery(
    getSubmissionItemForStaffQueryOptions({ itemId: Number(submissionItemId) }),
  );

  const { data: submissionPackage } = useSuspenseQuery(
    getStaffSubmissionPackageQueryOptions({ packageId: Number(submissionPackageId) }),
  );

  const formSubmission = submissionItem?.submissions?.find(
    (submission) => submission.type === SUBMISSION_TYPE.FORM,
  );

  const formData = useMemo(() => {
    if (!formSubmission?.submitted_form?.submission_json) return {};

    return {
      ...formSubmission.submitted_form.submission_json,
      conditionSatisfied: booleanToString(
        formSubmission.submitted_form.submission_json.conditionSatisfied,
      ),
      allRequirementsAddressed: booleanToString(
        formSubmission.submitted_form.submission_json.allRequirementsAddressed,
      ),
      informationAccurate: booleanToString(
        formSubmission.submitted_form.submission_json.informationAccurate,
      ),
      notes: formSubmission.submitted_form.submission_json?.notes,
    };
  }, [formSubmission]);

  if (!accountProject) return <Navigate to="/error" />;

  return (
    <SubmissionFormContainer>
      <FormFieldSection formData={formData} />
      {isProvidedPlan(submissionPackage) ? <NotesSection /> : <ReviewSection />}
    </SubmissionFormContainer>
  );
};
