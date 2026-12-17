import { PACKAGE_STATUS, PackageStatus, SubmissionPackageType } from "@/models/Package";
import type { DecisionWording } from "./Modals/ApproveSubmissionModal";

type DecisionActions = {
  /** Wording variant passed to the decision modals. */
  wording: DecisionWording;
  /** Status sent when staff confirm the positive decision. */
  positiveStatus: PackageStatus;
  positiveButtonLabel: string;
  negativeButtonLabel: string;
};

/**
 * The staff decision actions for a Type C package. A Revised Application is
 * accepted or not accepted; every other package is approved or not approved.
 */
export const getDecisionActions = (packageTypeName?: string): DecisionActions =>
  packageTypeName === SubmissionPackageType.REVISED_APPLICATION
    ? {
        wording: "acceptance",
        positiveStatus: PACKAGE_STATUS.ACCEPTED.value,
        positiveButtonLabel: "Accept Submission",
        negativeButtonLabel: "Not Accepted",
      }
    : {
        wording: "approval",
        positiveStatus: PACKAGE_STATUS.APPROVED.value,
        positiveButtonLabel: "Approve Submission",
        negativeButtonLabel: "Not Approved",
      };
