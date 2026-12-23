import { queryOptions, useQuery } from "@tanstack/react-query";
import { QUERY_KEY } from "./constants";
import { DocumentWorkPhase } from "@/models/DocumentWorkPhase";
import { submitRequest } from "@/utils/axiosUtils";

const getDocumentWorkPhasesByProjectId = async (
  projectId: number,
): Promise<DocumentWorkPhase[]> => {
  return await submitRequest<DocumentWorkPhase[]>({
    method: "GET",
    url: `projects/${projectId}/document-work-phases`,
  });
};

type UseGetDocumentWorkPhasesByProjectIdParams = {
  projectId?: number;
  enabled?: boolean;
};

export const getDocumentWorkPhasesByProjectIdQueryOptions = ({
  projectId,
  enabled = true,
}: UseGetDocumentWorkPhasesByProjectIdParams) =>
  queryOptions({
    queryKey: [QUERY_KEY.DOCUMENT_WORK_PHASES, projectId],
    queryFn: () => getDocumentWorkPhasesByProjectId(projectId!),
    staleTime: 5 * 60 * 1000,
    enabled: enabled && Boolean(projectId),
  });

/** The works and phase labels a project has submitted documents for. */
export const useGetDocumentWorkPhasesByProjectId = ({
  projectId,
  enabled = true,
}: UseGetDocumentWorkPhasesByProjectIdParams) => {
  return useQuery(
    getDocumentWorkPhasesByProjectIdQueryOptions({ projectId, enabled }),
  );
};
