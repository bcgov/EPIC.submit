import { useGetAccountProjectsByAccount } from "@/hooks/api/useProjects";
import { useAccount } from "@/store/accountStore";
import { SubListItem } from "./SubListItem";
import { SubListItemSkeleton } from "./SubListItemSkeleton";
import { expandStatusFilters } from "@/models/Status";
import { useProjectFilters } from "@/components/App/Filters/projectFilterStore";

export default function ProjectsSubRoutes() {
  const { accountId } = useAccount();
  const { filters } = useProjectFilters();
  const { data: accountProjects, isPending } = useGetAccountProjectsByAccount({
    accountId,
    searchOptions: { ...filters, status: expandStatusFilters(filters.status) },
  });

  if (isPending) return <SubListItemSkeleton />;

  return accountProjects?.map((accountProject) => (
    <SubListItem
      key={`sub-list-${accountProject.id}`}
      route={{
        name: accountProject.project.name,
        path: `/proponent/projects/${accountProject.id}`,
      }}
    />
  ));
}
