import { PACKAGE_STATUS, SubmissionPackage } from "@/models/Package";

/**
 * Whether the Withdraw Submission button must be disabled. The backend decides
 * (can_withdraw) with the same rules the withdraw endpoint enforces, so the
 * button never offers an action the API would reject. A package without the
 * flag (not loaded yet) is treated as not withdrawable.
 */
export function useWithdrawAvailability(
  submissionPackage?: SubmissionPackage,
): { isWithdrawDisabled: boolean } {
  const isWithdrawn = Boolean(
    submissionPackage?.status?.includes(PACKAGE_STATUS.WITHDRAWN.value),
  );
  return {
    isWithdrawDisabled: !submissionPackage?.can_withdraw || isWithdrawn,
  };
}
