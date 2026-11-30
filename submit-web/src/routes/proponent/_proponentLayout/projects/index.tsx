import ProjectFilters from "@/components/App/Filters/ProjectFilters";
import { useProjectFilters } from "@/components/App/Filters/projectFilterStore";
import { Projects, ProjectsSkeleton } from "@/components/App/Projects";
import { PageGrid } from "@/components/Shared/PageGrid";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useGetAccountProjectsByAccount } from "@/hooks/api/useProjects";
import { expandStatusFilters } from "@/models/Submission";
import { USER_TYPE } from "@/models/User";
import { useAccount } from "@/store/accountStore";
import { canFilterNotStarted } from "@/components/Shared/PermissionGate/utils";
import { Alert, Grid } from "@mui/material";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { Else, If, Then } from "react-if";

export const Route = createFileRoute("/proponent/_proponentLayout/projects/")({
  component: ProjectsPage,
  head: () => ({ meta: [{ title: "All Projects" }] }),
});

export function ProjectsPage() {
  const { accountId, userManagementRoles } = useAccount();
  const { filters, setFilters } = useProjectFilters();
  const {
    data: projectsData,
    searchIncomplete,
    isPending: isProjectsLoading,
    isError: isProjectsError,
  } = useGetAccountProjectsByAccount({
    accountId,
    searchOptions: {
      ...filters,
      ...(filters.status.length > 0 && {
        status: expandStatusFilters(filters.status),
      }),
    },
  });

  const { data: unfilteredProjectsData } = useGetAccountProjectsByAccount({
    accountId,
    searchOptions: {},
  });

  const hasApprovedConditionProject = useMemo(
    () =>
      unfilteredProjectsData?.some((p) => p.project.has_approved_condition) ??
      false,
    [unfilteredProjectsData],
  );

  const showNotStarted = canFilterNotStarted(unfilteredProjectsData, userManagementRoles);

  useEffect(() => {
    if (unfilteredProjectsData && userManagementRoles && !showNotStarted && filters.status.includes("NOT_STARTED")) {
      setFilters({ status: filters.status.filter(status => status !== "NOT_STARTED") });
    }
  }, [filters.status, setFilters, showNotStarted, unfilteredProjectsData, userManagementRoles]);

  useEffect(() => {
    if (isProjectsError) {
      notify.error("Failed to load projects");
    }
  }, [isProjectsError]);

  if (isProjectsError) {
    return <Navigate to={"/error"} />;
  }

  return (
    <PageGrid>
      <Grid size={12}>
        <ProjectFilters
          userType={USER_TYPE.PROPONENT}
          hideStatusFilter={!hasApprovedConditionProject}
          showNotStarted={showNotStarted}
        />
        {searchIncomplete && <Alert severity="warning">Some approved conditions could not be searched.</Alert>}
        <If condition={isProjectsLoading}>
          <Then>
            <ProjectsSkeleton />
          </Then>
          <Else>
            <Projects accountProjects={projectsData} />
          </Else>
        </If>
      </Grid>
    </PageGrid>
  );
}
