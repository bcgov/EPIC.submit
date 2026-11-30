import ProjectFilters from "@/components/App/Filters/ProjectFilters";
import { useProjectFilters } from "@/components/App/Filters/projectFilterStore";
import { Projects, ProjectsSkeleton } from "@/components/App/Projects";
import { PageGrid } from "@/components/Shared/PageGrid";
import { checkIfMPT } from "@/components/Shared/PermissionGate/utils";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { QUERY_KEY } from "@/hooks/api/constants";
import { getAccountProjects } from "@/hooks/api/useProjects";
import { expandStatusFilters } from "@/models/Submission";
import { USER_TYPE } from "@/models/User";
import { useAccount } from "@/store/accountStore";
import { Alert, Grid, Skeleton } from "@mui/material";
import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef } from "react";

export const Route = createFileRoute("/staff/_staffLayout/projects/")({
  component: ProjectsPage,
  head: () => ({ meta: [{ title: "All Projects" }] }),
});

type ProjectPageParam = { page: number; projectIds?: number[] };
const initialPageParam: ProjectPageParam = { page: 1 };
const pageSize = 3;

function ProjectsPage() {
  const { roles, userId } = useAccount();
  const { filters } = useProjectFilters();
  const filtered = Object.values(filters).some(value => value.length > 0);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const {
    data,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isPending,
    isFetching,
  } = useInfiniteQuery({
    initialPageParam: initialPageParam,
    queryKey: [QUERY_KEY.ACCOUNT_PROJECTS, userId, roles, filters],
    gcTime: 0,
    queryFn: ({ pageParam }) =>
      getAccountProjects({
        page: pageParam.projectIds ? 1 : pageParam.page,
        projectIds: pageParam.projectIds,
        includeMatches: filtered && pageParam.page === 1,
        pageSize: pageSize,
        searchOptions: {
          ...filters,
          ...(filters.status.length > 0 && {
            status: expandStatusFilters(filters.status),
          }),
        },
      }),
    getNextPageParam: (lastPage, pages): ProjectPageParam | undefined => {
      const page = pages.length + 1;
      const matches = pages[0].matching_ids;
      if (matches) {
        const ids = matches.slice((page - 1) * pageSize, page * pageSize);
        return ids.length ? { page, projectIds: ids } : undefined;
      }
      return lastPage.next_cursor ? { page: lastPage.next_cursor } : undefined;
    },
  });

  const isMPT = useMemo(() => checkIfMPT(roles), [roles]);

  useEffect(() => {
    if (error) {
      notify.error("Failed to load projects");
    }
  }, [error]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          hasNextPage &&
          !isFetchingNextPage &&
          !isFetching
        ) {
          fetchNextPage();
        }
      },
      { threshold: 1.0 },
    );

    const currentRef = loadMoreRef.current;
    if (currentRef) {
      observer.observe(currentRef);
    }

    return () => {
      if (currentRef) {
        observer.unobserve(currentRef);
      }
    };
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, isFetching]);

  if (error) {
    return <Navigate to={"/error"} />;
  }

  return (
    <PageGrid>
      <Grid size={12}>
        <ProjectFilters
          userType={USER_TYPE.STAFF}
          hideStatusFilter={!isMPT}
        />
        {isPending ? (
          <ProjectsSkeleton />
        ) : (
          <>
            {data.pages.some(page => page.search_incomplete) && (
              <Alert severity="warning">Some approved conditions could not be searched.</Alert>
            )}
            {data.pages.map((page, index) => (
              <Projects
                key={index}
                accountProjects={page.projects}
              />
            ))}
            <div ref={loadMoreRef} style={{ height: "1px" }} />
          </>
        )}
        {isFetchingNextPage && (
          <Skeleton
            variant="rectangular"
            height="320px"
            width="1448px"
            sx={{ marginTop: "1em" }}
          />
        )}
      </Grid>
    </PageGrid>
  );
}
