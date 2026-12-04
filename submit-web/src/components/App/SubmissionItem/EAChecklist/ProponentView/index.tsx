import { S3_FOLDER } from "@/models/documentUploadConfig";
import {
  GenericDocumentUploadSection,
  UploadSectionConfig
} from "@/components/App/DocumentUpload/GenericDocumentUploadSection";
import SubmissionActionButtons from "@/components/App/SubmissionItem/SubmissionActionButtons";
import { SubmissionFormContainer } from "@/components/App/SubmissionItem/SubmissionFormContainer";
import Form from "@/components/Shared/Forms/common";
import { SubmitLoaderBackdrop } from "@/components/Shared/Overlays/SubmitLoaderBackdrop";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { QUERY_KEY } from "@/hooks/api/constants";

import { useGetSubmissionPackage } from "@/hooks/api/usePackages";
import { useGetAccountProject } from "@/hooks/api/useProjects";
import { useSaveSubmission } from "@/hooks/api/useSubmissions";
import {
  SubmissionItemStatus, SUBMISSION_ITEM_STATUS,
  SUBMISSION_TYPE
} from "@/models/Submission";
import { SubmissionItem } from "@/models/SubmissionItem";
import { yupResolver } from "@hookform/resolvers/yup";
import { Grid } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate, useParams } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { BCDesignTokens } from "epic.theme";
import { useMemo, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { EAChecklistGuidelines } from "../EAChecklistGuidelines";
import {
  EarlyEngagementChecklistForm,
  earlyEngagementChecklistSchema
} from "../constants";
import { NOT_PASSWORD_PROTECTED_UPLOAD_HELPER_TEXT } from "@/utils/constants";

export const EarlyEngagementChecklistProponentView = () => {
  const {
    projectId: accountProjectIdParam,
    submissionPackageId,
    submissionId: submissionItemId,
  } = useParams({
    from: "/proponent/_proponentLayout/projects/$projectId/_projectLayout/submission-packages/$submissionPackageId/_submissionLayout/submissions/$submissionId",
  });

  const accountProjectId = Number(accountProjectIdParam);
  const { data: accountProject } = useGetAccountProject({
    accountProjectId,
  });

  const queryClient = useQueryClient();
  const submissionItem = queryClient.getQueryData<SubmissionItem>([
    QUERY_KEY.SUBMISSION_ITEM,
    Number(submissionItemId),
  ]);

  const navigate = useNavigate();

  const [isBackdropOpen, setIsBackdropOpen] = useState(false);

  const documentSubmissions = submissionItem?.submissions?.filter(
    (submission) => submission.type === SUBMISSION_TYPE.DOCUMENT,
  );

  const defaultDocumentValues = useMemo(() => {
    if (!documentSubmissions) return {};

    return {
      uploadDocuments: documentSubmissions
        .filter(
          (submission) =>
            submission.submitted_document?.folder ===
            S3_FOLDER.UPLOAD_DOCUMENTS.value,
        )
        .map((submission) => submission.submitted_document?.url),
    };
  }, [documentSubmissions]);

  const methods = useForm<EarlyEngagementChecklistForm>({
    resolver: yupResolver(earlyEngagementChecklistSchema),
    mode: "onSubmit",
    defaultValues: {
      ...defaultDocumentValues,
    },
  });

  const { handleSubmit } = methods;

  const { refetch } = useGetSubmissionPackage({
    packageId: Number(submissionPackageId),
  });

  const { mutateAsync: callSaveSubmission } = useSaveSubmission({
    accountProjectId,
    submissionItem,
  });

  const handleCompleteForm = (formData: EarlyEngagementChecklistForm) => {
    if (!formData.uploadDocuments?.length) {
      saveSubmission(
        formData,
        submissionItem?.status != SUBMISSION_ITEM_STATUS.COMPLETED.value
          ? submissionItem?.status
          : SUBMISSION_ITEM_STATUS.PARTIALLY_COMPLETED.value,
      );
    } else {
      saveSubmission(formData, SUBMISSION_ITEM_STATUS.COMPLETED.value);
    }
  };

  const saveSubmission = async (
    _formData: EarlyEngagementChecklistForm,
    status?: SubmissionItemStatus,
  ) => {
    try {
      setIsBackdropOpen(true);
      await callSaveSubmission({
        data: {
          type: SUBMISSION_TYPE.FORM,
          status,
          item_id: submissionItemId,
          data: {},
        },
      });
      await refetch();
      notify.success("Submission saved successfully");
      navigate({
        to: `/proponent/projects/${accountProjectId}/submission-packages/${submissionPackageId}`,
      });
    } catch (error) {
      const errorMessage =
        isAxiosError(error) && error.response?.data?.message
          ? error.response.data.message
          : "Failed to save submission";
      notify.error(errorMessage);
    } finally {
      setIsBackdropOpen(false);
    }
  };

  const documentUploadSections: UploadSectionConfig[] = useMemo(
    () => [
      {
        name: "uploadDocuments",
        label: "your Early Engagement Checklist",
        tableHeader: "Early Engagement Checklist",
        destination: S3_FOLDER.UPLOAD_DOCUMENTS,
        description: NOT_PASSWORD_PROTECTED_UPLOAD_HELPER_TEXT,
      },
    ],
    [],
  );

  if (!accountProject) return <Navigate to="/error" />;
  return (
    <SubmissionFormContainer>
      <SubmitLoaderBackdrop isOpen={isBackdropOpen} />
      <FormProvider {...methods}>
        <Form methods={methods}>
          <Grid container spacing={BCDesignTokens.layoutMarginMedium}>
            <Grid size={12}>
              <EAChecklistGuidelines />
            </Grid>
            <Grid size={12}>
              <GenericDocumentUploadSection
                sections={documentUploadSections}
                title="Document Upload"
              />
            </Grid>
            <SubmissionActionButtons
              onSubmit={handleSubmit(handleCompleteForm)}
              submitButtonText="Save & Exit"
            />
          </Grid>
        </Form>
      </FormProvider>
    </SubmissionFormContainer>
  );
};
