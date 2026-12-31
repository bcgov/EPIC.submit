import { LoadingButton } from "@/components/Shared/LoadingButton";
import PermissionsGate from "@/components/Shared/PermissionGate";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { UnfinishedUploadsCheck } from "@/components/Shared/UnfinishedUploadsCheck";
import { useUpdateStateSubmissionPackage } from "@/hooks/api/usePackages";
import { QUERY_KEY } from "@/hooks/api/constants";
import { PACKAGE_STATUS, SubmissionPackage, SubmissionPackageType } from "@/models/Package";
import { EPIC_SUBMIT_ROLE } from "@/models/Role";
import { useQueryClient } from "@tanstack/react-query";

export default function MarkAsProvidedButton({
  submissionPackage,
}: {
  submissionPackage: SubmissionPackage;
}) {
  const isIem = submissionPackage.type.name === SubmissionPackageType.IEM;
  const queryClient = useQueryClient();
  const { mutate, isPending } = useUpdateStateSubmissionPackage({
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [QUERY_KEY.SUBMISSION_ITEM] });
      queryClient.invalidateQueries({ queryKey: [QUERY_KEY.PACKAGE_VERSIONS] });
      notify.success(isIem ? "IEM ToE marked as provided" : "Plan marked as provided");
    },
    onError: () => notify.error(`Failed to mark ${isIem ? "IEM ToE" : "plan"} as provided`),
  });

  if (
    !submissionPackage.submitted_on ||
    submissionPackage.completed_on ||
    submissionPackage.status.includes(PACKAGE_STATUS.WITHDRAWN.value)
  )
    return null;

  return (
    <PermissionsGate scopes={[EPIC_SUBMIT_ROLE.mp_edit]}>
      <UnfinishedUploadsCheck>
        <LoadingButton
          variant="outlined"
          color="primary"
          loading={isPending}
          disabled={isPending}
          onClick={() =>
            mutate({
              packageId: submissionPackage.id,
              data: { status: PACKAGE_STATUS.PROVIDED.value },
            })
          }
        >
          Mark as Provided
        </LoadingButton>
      </UnfinishedUploadsCheck>
    </PermissionsGate>
  );
}
