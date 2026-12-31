import { AccountProject, Project } from "@/models/Project";
import { submitRequest } from "@/utils/axiosUtils";
import { queryOptions, useMutation, useQuery } from "@tanstack/react-query";
import { AccountStoreState, useAccount } from "@/store/accountStore";
import { Options } from "./types";
import { defaultUseQueryOptions, QUERY_KEY } from "./constants";

interface GetPackagesByAccountIdResponse {
  project_id: string;
  packages: [
    {
      id: number;
      name: string;
      original_package_id: number;
    },
  ];
}

const loadProjectsByProponentId = (proponentId?: number) => {
  if (!proponentId) {
    return Promise.reject(new Error("Proponent ID is required"));
  }
  return submitRequest<Project[]>({
    url: `/projects/proponents/${proponentId}`,
  });
};

const addProjects = ({
  accountId,
  projectIds,
}: {
  accountId: number;
  projectIds: number[];
}) => {
  return submitRequest({
    url: `/projects/accounts/${accountId}`,
    method: "post",
    data: {
      project_ids: projectIds,
    },
  });
};

export const useLoadProjectsByProponentId = (proponentId?: number) => {
  return useQuery({
    queryKey: [QUERY_KEY.PROJECTS, proponentId],
    queryFn: () => loadProjectsByProponentId(proponentId),
    enabled: Boolean(proponentId),
    retry: false,
  });
};

type GetProjectsByAccountParams = {
  accountId?: number;
  searchOptions?: Record<string, string | number | string[]>;
};

const getAccountProjectsByAccountId = ({
  accountId,
  searchOptions,
}: GetProjectsByAccountParams) => {
  // Initialize URL with base path and account ID
  const url = `/projects/accounts/${accountId}`;

  return submitRequest<{projects: AccountProject[]; search_incomplete: boolean}>({
    url,
    params: { ...searchOptions, include_search_info: true },
  });
};

const getAccountPackagesByAccountId = ({
  accountId,
  searchOptions,
}: GetProjectsByAccountParams) => {
  // Initialize URL with base path and account ID
  const url = `/accounts/${accountId}/packages`;

  return submitRequest<GetPackagesByAccountIdResponse[]>({
    url,
    params: searchOptions,
  });
};

export const useAddProjects = (options?: Options) => {
  return useMutation({
    mutationFn: addProjects,
    ...options,
  });
};

type UseGetProjectsByAccountParams = {
  accountId: number | null | undefined;
  searchOptions?: Record<string, string | number | string[]>;
  customQueryOptions?: Record<string, unknown>;
};

export const getAccountProjectsByAccountQueryOptions = ({
  accountId,
  searchOptions,
  customQueryOptions = {},
}: UseGetProjectsByAccountParams, viewer?: Pick<AccountStoreState, "userId" | "userManagementRoles">) =>
  queryOptions({
    queryKey: [QUERY_KEY.ACCOUNT_PROJECTS, accountId, searchOptions, viewer],
    queryFn: () =>
      getAccountProjectsByAccountId({
        accountId: accountId as number,
        searchOptions,
      }),
    enabled: Boolean(accountId),
    ...defaultUseQueryOptions,
    staleTime: 0,
    ...customQueryOptions,
  });

export const useGetAccountProjectsByAccount = ({
  accountId,
  searchOptions,
}: UseGetProjectsByAccountParams) => {
  const { userId, userManagementRoles } = useAccount();
  const query = useQuery(getAccountProjectsByAccountQueryOptions(
    { accountId, searchOptions },
    { userId, userManagementRoles },
  ));
  return { ...query, data: query.data?.projects, searchIncomplete: query.data?.search_incomplete };
};

type GetAccountProjectsByIdParams = {
  accountProjectId: number;
};
const getAccountProjectById = ({
  accountProjectId,
}: GetAccountProjectsByIdParams) => {
  return submitRequest<AccountProject>({
    url: `projects/${accountProjectId}`,
  });
};

type UseGetAccountProjectByIdParams = {
  accountProjectId: number | null | undefined;
  enabled?: boolean;
};

export const getAccountProjectQueryOptions = (
  accountProjectId?: number | null,
  enabled: boolean = true,
) =>
  queryOptions({
    queryKey: [QUERY_KEY.ACCOUNT_PROJECT, accountProjectId],
    queryFn: () =>
      getAccountProjectById({ accountProjectId: accountProjectId as number }),
    enabled: enabled && !!accountProjectId,
    ...defaultUseQueryOptions,
    staleTime: 0,
  });

export const useGetAccountProject = ({
  accountProjectId,
  enabled = true,
}: UseGetAccountProjectByIdParams) => {
  const options = getAccountProjectQueryOptions(accountProjectId, enabled);
  return useQuery(options);
};

type GetAccountProjectsByIdForStaffParams = {
  accountProjectId: number;
};
const getAccountProjectByIdForStaff = ({
  accountProjectId,
}: GetAccountProjectsByIdForStaffParams) => {
  return submitRequest<AccountProject>({
    url: `projects/${accountProjectId}`,
  });
};

type UseGetAccountProjectByIdForStaffParams = {
  accountProjectId: number;
  enabled?: boolean;
};

export const getAccountProjectForStaffQueryOptions = (
  accountProjectId: number,
  enabled: boolean = true,
) =>
  queryOptions({
    queryKey: [QUERY_KEY.ACCOUNT_PROJECT, accountProjectId],
    queryFn: () => getAccountProjectByIdForStaff({ accountProjectId }),
    enabled: enabled && Boolean(accountProjectId),
    ...defaultUseQueryOptions,
    // See getAccountProjectQueryOptions: always refetch on navigation so
    // changes made in another session are reflected without a hard refresh.
    staleTime: 0,
  });

export const useGetAccountProjectForStaff = ({
  accountProjectId,
  enabled = true,
}: UseGetAccountProjectByIdForStaffParams) => {
  const options = getAccountProjectForStaffQueryOptions(accountProjectId, enabled);
  return useQuery(options);
};

type GetProjectsByParams = {
  projectIds?: number[];
  includeMatches?: boolean;
  searchOptions?: Record<string, string | number | string[]>;
  page?: number;
  pageSize?: number;
};

export type AccountProjectPage = {
  matching_ids?: number[];
  search_incomplete?: boolean;
  projects: AccountProject[];
  next_cursor: number | null;
  total: number;
};
export const getAccountProjects = ({
  searchOptions,
  page,
  pageSize,
  projectIds,
  includeMatches,
}: GetProjectsByParams) => {
  const url = "/projects";

  return submitRequest<AccountProjectPage>({
    url,
    params: {
      ...searchOptions,
      page: page,
      page_size: pageSize,
      ...(includeMatches && { include_matches: true }),
      ...(projectIds && { project_ids: projectIds }),
    },
  });
};

type UseGetProjectsParams = {
  searchOptions?: Record<string, string | number | string[]>;
  page?: number;
  pageSize?: number;
};

export const getAccountProjectsQueryOptions = ({
  searchOptions,
  page,
  pageSize,
}: UseGetProjectsParams) =>
  queryOptions({
    queryKey: [QUERY_KEY.ACCOUNT_PROJECTS, searchOptions, page, pageSize],
    queryFn: () => getAccountProjects({ searchOptions, page, pageSize }),
    ...defaultUseQueryOptions,
    staleTime: 0,
  });

export const useGetAccountProjects = ({
  searchOptions,
  page,
  pageSize,
}: UseGetProjectsParams) => {
  const options = getAccountProjectsQueryOptions({
    searchOptions,
    page,
    pageSize,
  });
  return useQuery(options);
};

export const getAccountPackagesByAccountIdQueryOptions = ({
  accountId,
  searchOptions,
  customQueryOptions = {},
}: UseGetProjectsByAccountParams) =>
  queryOptions({
    queryKey: [QUERY_KEY.ACCOUNT_SUBMISSION_PACKAGES, accountId],
    queryFn: () =>
      getAccountPackagesByAccountId({
        accountId: accountId as number,
        searchOptions,
      }),
    enabled: Boolean(accountId),
    staleTime: 0,
    ...customQueryOptions,
  });

export const useGetAccountPackagesByAccountId = ({
  accountId,
  searchOptions,
}: UseGetProjectsByAccountParams) => {
  const options = getAccountPackagesByAccountIdQueryOptions({
    accountId,
    searchOptions,
  });
  return useQuery(options);
};

const getAccountProjectsByUserId = ({ userId }: { userId: number }) => {
  // Initialize URL with base path and account ID
  const url = `/projects/users/${userId}`;

  return submitRequest<AccountProject[]>({
    url,
  });
};

type UseGetProjectsByUserIdParams = {
  userId: number;
};

export const getAccountProjectsByUserQueryOptions = ({
  userId,
}: UseGetProjectsByUserIdParams) =>
  queryOptions({
    queryKey: [QUERY_KEY.USER_PROJECTS, userId],
    queryFn: () => getAccountProjectsByUserId({ userId }),
    enabled: Boolean(userId),
  });

export const useGetAccountProjectsByUserId = ({
  userId,
}: UseGetProjectsByUserIdParams) => {
  const options = getAccountProjectsByUserQueryOptions({ userId });
  return useQuery(options);
};
