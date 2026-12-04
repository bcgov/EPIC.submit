import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { submitRequest } from "@/utils/axiosUtils";
import { AdminPhase } from "@/models/PackageTypeAdmin";
import { QUERY_KEY } from "./constants";
import { Options } from "./types";

const PHASES_URL = "staff/track-phases";

export const getAdminPhasesQueryOptions = () =>
  queryOptions({
    queryKey: [QUERY_KEY.ADMIN_PHASES],
    queryFn: () =>
      submitRequest<AdminPhase[]>({ method: "GET", url: PHASES_URL }),
    staleTime: 0,
  });

export const useGetAdminPhases = () => useQuery(getAdminPhasesQueryOptions());

const updatePhaseSubmit = ({
  phaseId,
  enableSubmit,
}: {
  phaseId: number;
  enableSubmit: boolean;
}) =>
  submitRequest<AdminPhase>({
    url: `${PHASES_URL}/${phaseId}`,
    method: "put",
    data: { enable_submit: enableSubmit },
  });

/**
 * Turn submissions on or off for a phase. Everything that depends on the flag is refreshed: the
 * phase list, the phase lookups of the package type form, and the package types offered to proponents.
 */
export const useUpdatePhaseSubmit = (options?: Options) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updatePhaseSubmit,
    ...options,
    onSuccess: (phase) => {
      options?.onSuccess?.(phase);
      [
        QUERY_KEY.ADMIN_PHASES,
        QUERY_KEY.PACKAGE_TYPE_LOOKUPS,
        QUERY_KEY.ADMIN_PACKAGE_TYPES,
        QUERY_KEY.PACKAGE_TYPES,
      ].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
    },
  });
};
