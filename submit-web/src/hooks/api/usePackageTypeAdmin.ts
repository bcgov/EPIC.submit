import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { submitRequest } from "@/utils/axiosUtils";
import {
  AdminItemType,
  ItemTypeCreatePayload,
  ItemTypeUpdatePayload,
  PackageTypeAdminDetail,
  PackageTypeCreatePayload,
  PackageTypeExport,
  PackageTypeImportResult,
  PackageTypeLookups,
  PackageTypeSummary,
  PackageTypeUpdatePayload,
} from "@/models/PackageTypeAdmin";
import { QUERY_KEY } from "./constants";
import { Options } from "./types";

const PACKAGE_TYPES_URL = "staff/package-types";
const ITEM_TYPES_URL = "staff/item-types";

export const getAdminPackageTypesQueryOptions = () =>
  queryOptions({
    queryKey: [QUERY_KEY.ADMIN_PACKAGE_TYPES],
    queryFn: () =>
      submitRequest<PackageTypeSummary[]>({
        method: "GET",
        url: PACKAGE_TYPES_URL,
      }),
    staleTime: 0,
  });

export const useGetAdminPackageTypes = () =>
  useQuery(getAdminPackageTypesQueryOptions());

export const getAdminPackageTypeQueryOptions = (packageTypeId: number) =>
  queryOptions({
    queryKey: [QUERY_KEY.ADMIN_PACKAGE_TYPES, packageTypeId],
    queryFn: () =>
      submitRequest<PackageTypeAdminDetail>({
        method: "GET",
        url: `${PACKAGE_TYPES_URL}/${packageTypeId}`,
      }),
    staleTime: 0,
    // A background refetch must not reset a form that is being edited.
    refetchOnWindowFocus: false,
  });

export const useGetAdminPackageType = (packageTypeId?: number) =>
  useQuery({
    ...getAdminPackageTypeQueryOptions(packageTypeId as number),
    enabled: Boolean(packageTypeId),
  });

export const getPackageTypeLookupsQueryOptions = () =>
  queryOptions({
    queryKey: [QUERY_KEY.PACKAGE_TYPE_LOOKUPS],
    queryFn: () =>
      submitRequest<PackageTypeLookups>({
        method: "GET",
        url: `${PACKAGE_TYPES_URL}/lookups`,
      }),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

export const useGetPackageTypeLookups = () =>
  useQuery(getPackageTypeLookupsQueryOptions());

export const getAdminItemTypesQueryOptions = () =>
  queryOptions({
    queryKey: [QUERY_KEY.ADMIN_ITEM_TYPES],
    queryFn: () =>
      submitRequest<AdminItemType[]>({
        method: "GET",
        url: ITEM_TYPES_URL,
      }),
    staleTime: 0,
  });

export const useGetAdminItemTypes = () =>
  useQuery(getAdminItemTypesQueryOptions());

/** Keep the admin screens and the proponent package type lists fresh after a change. */
const useInvalidatePackageTypes = () => {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [QUERY_KEY.ADMIN_PACKAGE_TYPES] }),
      queryClient.invalidateQueries({ queryKey: [QUERY_KEY.ADMIN_ITEM_TYPES] }),
      queryClient.invalidateQueries({ queryKey: [QUERY_KEY.PACKAGE_TYPE_LOOKUPS] }),
      queryClient.invalidateQueries({ queryKey: [QUERY_KEY.PACKAGE_TYPES] }),
    ]);
};

type CreatePackageTypeResponse = { id: number; name: string; created: boolean };

const createPackageType = ({ data }: { data: PackageTypeCreatePayload }) =>
  submitRequest<CreatePackageTypeResponse>({
    url: PACKAGE_TYPES_URL,
    method: "post",
    data,
  });

export const useCreatePackageType = (options?: Options) => {
  const invalidate = useInvalidatePackageTypes();
  return useMutation({
    mutationFn: createPackageType,
    ...options,
    onSuccess: (result) => {
      options?.onSuccess?.(result);
      invalidate();
    },
  });
};

const updatePackageType = ({
  packageTypeId,
  data,
}: {
  packageTypeId: number;
  data: PackageTypeUpdatePayload;
}) =>
  submitRequest<PackageTypeAdminDetail>({
    url: `${PACKAGE_TYPES_URL}/${packageTypeId}`,
    method: "put",
    data,
  });

export const useUpdatePackageType = (options?: Options) => {
  const invalidate = useInvalidatePackageTypes();
  return useMutation({
    mutationFn: updatePackageType,
    ...options,
    onSuccess: (result) => {
      options?.onSuccess?.(result);
      invalidate();
    },
  });
};

const createItemType = ({ data }: { data: ItemTypeCreatePayload }) =>
  submitRequest<AdminItemType>({
    url: ITEM_TYPES_URL,
    method: "post",
    data,
  });

export const useCreateItemType = (options?: Options) => {
  const invalidate = useInvalidatePackageTypes();
  return useMutation({
    mutationFn: createItemType,
    ...options,
    onSuccess: (result) => {
      options?.onSuccess?.(result);
      invalidate();
    },
  });
};

const updateItemType = ({
  itemTypeId,
  data,
}: {
  itemTypeId: number;
  data: ItemTypeUpdatePayload;
}) =>
  submitRequest<AdminItemType>({
    url: `${ITEM_TYPES_URL}/${itemTypeId}`,
    method: "put",
    data,
  });

export const useUpdateItemType = (options?: Options) => {
  const invalidate = useInvalidatePackageTypes();
  return useMutation({
    mutationFn: updateItemType,
    ...options,
    onSuccess: (result) => {
      options?.onSuccess?.(result);
      invalidate();
    },
  });
};

/** Fetch the configuration of a package type for import in another environment. */
export const fetchPackageTypeExport = (packageTypeId: number) =>
  submitRequest<PackageTypeExport>({
    method: "GET",
    url: `${PACKAGE_TYPES_URL}/${packageTypeId}/export`,
  });

export const useExportPackageType = (options?: Options) =>
  useMutation({
    mutationFn: ({ packageTypeId }: { packageTypeId: number }) => fetchPackageTypeExport(packageTypeId),
    ...options,
  });

const importPackageType = ({ data, dryRun }: { data: unknown; dryRun: boolean }) =>
  submitRequest<PackageTypeImportResult>({
    url: `${PACKAGE_TYPES_URL}/import${dryRun ? "?dry_run=true" : ""}`,
    method: "post",
    data,
  });

export const useImportPackageType = (options?: Options) => {
  const invalidate = useInvalidatePackageTypes();
  return useMutation({
    mutationFn: importPackageType,
    ...options,
    onSuccess: (result: PackageTypeImportResult) => {
      options?.onSuccess?.(result);
      if (!result.dry_run) invalidate();
    },
  });
};