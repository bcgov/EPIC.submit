import { NewWorkPackageSubmission } from "@/components/App/NewSubmission/NewWorkPackageSubmission";
import { NewManagementPlan } from "@/components/App/NewSubmission/NewManagementPlan";
import { ContentBoxSkeleton } from "@/components/Shared/Layouts/ContentBox/ContentBoxSkeleton";
import { SubmitLoaderBackdrop } from "@/components/Shared/Overlays/SubmitLoaderBackdrop";
import { PageGrid } from "@/components/Shared/PageGrid";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useCreateSubmissionPackage } from "@/hooks/api/usePackages";
import { useGetAccountProject } from "@/hooks/api/useProjects";
import { planSelectionSchema } from "@/models/ManagementPlan";
import { SubmissionPackage } from "@/models/Package";
import { canCreateProjectPackage } from "@/components/Shared/PermissionGate/utils";
import { useNewSubmissionStore } from "@/store/newSubmissionStore";
import { useAccount } from "@/store/accountStore";
import { Grid } from "@mui/material";
import {
  createFileRoute,
  Navigate,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";

const newSubmissionSearchSchema = z.object({
  workId: z.number().optional(),
  plan: planSelectionSchema.optional(),
});

export const Route = createFileRoute(
  "/proponent/_proponentLayout/projects/$projectId/_projectLayout/new-submission",
)({
  component: NewSubmission,
  head: ({ match }) => ({
    meta: [{ title: match.search.plan?.plan_name ?? "New Submission" }],
  }),
  validateSearch: newSubmissionSearchSchema,
  beforeLoad: ({
    context: { account },
    search,
    params: { projectId: accountProjectId },
  }) => {
    if (!search.workId && !search.plan) {
      throw redirect({
        to: "/proponent/projects/$projectId",
        params: { projectId: accountProjectId },
      });
    }
    if (!account || account.isLoading) {
      return;
    }

    if (
      !canCreateProjectPackage(
        Number(accountProjectId),
        account.userManagementRoles,
      )
    ) {
      throw redirect({
        to: "/unauthorized",
      });
    }
  },
});

export function NewSubmission() {
  const { projectId } = Route.useParams();
  const { isLoading, userManagementRoles } = useAccount();
  const { workId, plan } = Route.useSearch();
  const navigate = useNavigate();

  const { data: accountProject, isPending: isProjectPending } =
    useGetAccountProject({
      accountProjectId: Number(projectId),
    });

  const { setAccountProject, reset } = useNewSubmissionStore();

  const {
    mutate: createSubmissionPackage,
    isPending: isCreatingSubmissionPackagePending,
  } = useCreateSubmissionPackage({
    onError: () => notify.error("Failed to create submission package"),
    onSuccess: (createdSubmissionPackage: SubmissionPackage) => {
      notify.success("Submission package created successfully");
      navigate({
        to: `/proponent/projects/${projectId}/submission-packages/${createdSubmissionPackage.id}`,
      });
    },
  });

  const handleSubmit = (data: any) => {
    createSubmissionPackage({
      accountProjectId: Number(projectId),
      data,
    });
  };

  // Sync query data to store
  useEffect(() => {
    setAccountProject(accountProject ?? null, workId);
  }, [accountProject, setAccountProject, workId]);

  // Reset store on unmount
  useEffect(() => () => reset(), [reset]);

  if (isProjectPending || isLoading)
    return (
      <PageGrid>
        <Grid size={12}>
          <ContentBoxSkeleton />
        </Grid>
      </PageGrid>
    );

  if (!canCreateProjectPackage(Number(projectId), userManagementRoles))
    return <Navigate to="/unauthorized" />;
  if (!accountProject) return <Navigate to="/error" />;

  return (
    <PageGrid>
      <SubmitLoaderBackdrop isOpen={isCreatingSubmissionPackagePending} />
      {workId ? (
        <NewWorkPackageSubmission onSubmit={handleSubmit} />
      ) : plan && accountProject ? (
        <NewManagementPlan
          key={JSON.stringify(plan)}
          selection={plan}
          accountProject={accountProject}
        />
      ) : null}
    </PageGrid>
  );
}
