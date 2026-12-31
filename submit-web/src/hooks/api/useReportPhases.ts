import { useQuery } from "@tanstack/react-query";
import { submitRequest } from "@/utils/axiosUtils";

/** Active phases in the order maintained by the Conditions repository. */
export function useReportPhases() {
  return useQuery({
    queryKey: ["report-phases"],
    queryFn: () => submitRequest<{ phases: string[] }>({ url: "/packages/report-phases" }),
  });
}
