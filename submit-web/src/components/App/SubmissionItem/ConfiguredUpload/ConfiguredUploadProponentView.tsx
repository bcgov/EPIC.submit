import { useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "@tanstack/react-router";
import { FormProvider, Resolver, useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { Grid } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { useGetAccountProject } from "@/hooks/api/useProjects";
import { useGetSubmissionPackage } from "@/hooks/api/usePackages";
import { useSaveSubmission } from "@/hooks/api/useSubmissions";
import { QUERY_KEY } from "@/hooks/api/constants";
import { SubmissionFormContainer } from "@/components/App/SubmissionItem/SubmissionFormContainer";
import SubmissionActionButtons from "@/components/App/SubmissionItem/SubmissionActionButtons";
import { SubmitLoaderBackdrop } from "@/components/Shared/Overlays/SubmitLoaderBackdrop";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import Form from "@/components/Shared/Forms/common";
import { GenericDocumentUploadSection } from "@/components/App/DocumentUpload/GenericDocumentUploadSection";
import {
  ConfiguredUploadForm,
  DEFAULT_CONFIGURED_UPLOAD_TITLE,
  buildUploadSchema,
  buildUploadSections,
  getCompletionStatus,
  hasUploadSections,
} from "@/components/App/DocumentUpload/configuredUpload";
import { SUBMISSION_TYPE, SubmissionItemStatus } from "@/models/Submission";
import { SubmissionItem } from "@/models/SubmissionItem";
import { UploadConfig } from "@/models/PackageTypeAdmin";
import { UploadIntro } from "@/components/App/DocumentUpload/UploadIntro";
import { isBlankRichText } from "@/components/App/DocumentUpload/introHtml";
import { UploadNotConfigured } from "./UploadNotConfigured";

type ConfiguredUploadProponentViewProps = Readonly<{
  submissionItem: SubmissionItem;
}>;

/** First submission of an upload item type, rendered from the saved upload configuration. */
export const ConfiguredUploadProponentView = ({
  submissionItem,
}: ConfiguredUploadProponentViewProps) => {
  const config = submissionItem.type.upload_config;
  if (!hasUploadSections(config)) {
    return <UploadNotConfigured />;
  }
  return (
    <ConfiguredUploadFormBody
      submissionItem={submissionItem}
      config={config}
    />
  );
};

const ConfiguredUploadFormBody = ({
  submissionItem,
  config,
}: ConfiguredUploadProponentViewProps & { config: UploadConfig }) => {
  const {
    projectId: accountProjectIdParam,
    submissionPackageId,
    submissionId: submissionItemId,
  } = useParams({
    from: "/proponent/_proponentLayout/projects/$projectId/_projectLayout/submission-packages/$submissionPackageId/_submissionLayout/submissions/$submissionId",
  });

  const accountProjectId = Number(accountProjectIdParam);
  const { data: accountProject } = useGetAccountProject({ accountProjectId });
  const queryClient = useQueryClient();
  const cachedItem = queryClient.getQueryData<SubmissionItem>([
    QUERY_KEY.SUBMISSION_ITEM,
    Number(submissionItemId),
  ]);
  const navigate = useNavigate();
  const [isBackdropOpen, setIsBackdropOpen] = useState(false);

  const sections = useMemo(() => buildUploadSections(config), [config]);

  const defaultDocumentValues = useMemo(() => {
    const documents = cachedItem?.submissions?.filter(
      (submission) => submission.type === SUBMISSION_TYPE.DOCUMENT,
    );
    if (!documents) return {};
    return Object.fromEntries(
      sections.map((section) => [
        section.name,
        documents
          .filter(
            (submission) =>
              submission.submitted_document?.folder ===
              section.destination.value,
          )
          .map((submission) => submission.submitted_document?.url),
      ]),
    );
  }, [cachedItem, sections]);

  const methods = useForm<ConfiguredUploadForm>({
    resolver: yupResolver(
      buildUploadSchema(sections),
    ) as unknown as Resolver<ConfiguredUploadForm>,
    mode: "onSubmit",
    defaultValues: defaultDocumentValues,
  });
  const { handleSubmit } = methods;

  const { refetch } = useGetSubmissionPackage({
    packageId: Number(submissionPackageId),
  });
  const { mutateAsync: callSaveSubmission } = useSaveSubmission({
    accountProjectId,
    submissionItem: cachedItem,
  });

  const saveSubmission = async (status?: SubmissionItemStatus) => {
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

  const handleCompleteForm = (formData: ConfiguredUploadForm) =>
    saveSubmission(
      getCompletionStatus(
        formData,
        config,
        (cachedItem ?? submissionItem).status,
      ),
    );

  if (!accountProject) return <Navigate to="/error" />;
  return (
    <SubmissionFormContainer>
      <SubmitLoaderBackdrop isOpen={isBackdropOpen} />
      <FormProvider {...methods}>
        <Form methods={methods}>
          <Grid container spacing={BCDesignTokens.layoutMarginMedium}>
            {!isBlankRichText(config.intro) && (
              <Grid size={12}>
                <UploadIntro intro={config.intro} />
              </Grid>
            )}
            <Grid size={12}>
              <GenericDocumentUploadSection
                sections={sections}
                title={config.title?.trim() || DEFAULT_CONFIGURED_UPLOAD_TITLE}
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
