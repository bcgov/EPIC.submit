import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ManagementPlanGroup, PlanSelection } from "@/models/ManagementPlan";
import { SubmissionPackage } from "@/models/Package";
import { useAccount } from "@/store/accountStore";
import { submitRequest } from "@/utils/axiosUtils";
import { QUERY_KEY } from "./constants";

const endpoint = (accountProjectId: number) =>
  `/projects/${accountProjectId}/management-plans`;

export function useManagementPlans(accountProjectId: number, enabled = true) {
  const { userId, userType, roles, userManagementRoles } = useAccount();
  const projectRoles = userManagementRoles?.filter(
    (role) => role.account_project_id === accountProjectId,
  );
  return useQuery({
    queryKey: [
      QUERY_KEY.MANAGEMENT_PLANS,
      accountProjectId,
      userId,
      userType,
      roles,
      projectRoles,
    ],
    queryFn: () =>
      submitRequest<{ groups: ManagementPlanGroup[] }>({
        url: endpoint(accountProjectId),
      }),
    enabled,
    retry: false,
  });
}

export function useStartManagementPlan(accountProjectId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (
      selection: PlanSelection & { supporting_condition_numbers: number[] },
    ) =>
      submitRequest<SubmissionPackage>({
        url: endpoint(accountProjectId),
        method: "post",
        data: selection,
      }),
    onSuccess: (pkg) => {
      client.setQueryData([QUERY_KEY.SUBMISSION_PACKAGE, pkg.id], pkg);
      void client.invalidateQueries({
        queryKey: [QUERY_KEY.MANAGEMENT_PLANS, accountProjectId],
      });
      void client.invalidateQueries({
        queryKey: [QUERY_KEY.ACCOUNT_PROJECT, accountProjectId],
      });
      void client.invalidateQueries({ queryKey: [QUERY_KEY.ACCOUNT_PROJECTS] });
    },
  });
}
