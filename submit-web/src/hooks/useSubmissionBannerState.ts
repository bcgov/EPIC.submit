import { useMemo } from "react";
import { PACKAGE_STATUS, PackageVersion, SubmissionPackage, SubmissionPackageType } from "@/models/Package";
import { AppConfig } from "@/utils/config";

interface SubmissionBannerStateInput {
  submissionPackage: SubmissionPackage | undefined;
  packageVersions?: PackageVersion[];
  hasUpdatedItems: boolean;
  isRevisionRequired: boolean;
}

interface SubmissionBannerState {
  showSubmissionConfirmation: boolean;
  showApprovalBanner: boolean;
  showNotApprovedBanner: boolean;
  showRevisionRequiredBanner: boolean;
  contactEmail: string;
}

export function useSubmissionBannerState({
  submissionPackage,
  packageVersions,
  hasUpdatedItems,
  isRevisionRequired,
}: SubmissionBannerStateInput): SubmissionBannerState {
  return useMemo(() => {
    if (!submissionPackage) {
      return {
        showSubmissionConfirmation: false,
        showApprovalBanner: false,
        showNotApprovedBanner: false,
        showRevisionRequiredBanner: false,
        contactEmail: AppConfig.supportMpEmail,
      };
    }

    const status = submissionPackage.status;
    const isWorkPackage = Boolean(submissionPackage.account_project_work);
    const version = packageVersions?.find(
      (v) => v.package_id === submissionPackage.id
    );
  
    // Resolve the contact email based on package type
    const contactEmail = isWorkPackage
      ? submissionPackage.account_project_work?.work?.contact_email ||
        AppConfig.supportIpdEmail
      : AppConfig.supportMpEmail;

    // Terminal state checks
    const acceptedStatuses = [PACKAGE_STATUS.APPROVED.value, PACKAGE_STATUS.REVIEWED.value, PACKAGE_STATUS.ACCEPTED.value];
    const isApproved = acceptedStatuses.some(s => status.includes(s));
    const isNotApproved =
      status.includes(PACKAGE_STATUS.NOT_APPROVED.value) ||
      status.includes(PACKAGE_STATUS.NOT_ACCEPTED.value);
    const isProvided = status.includes(PACKAGE_STATUS.PROVIDED.value);
    const isWithdrawn = status.includes(PACKAGE_STATUS.WITHDRAWN.value);
    const isLatest = version ? version.is_latest : true;

    // Terminal banners take precedence
    const showNotApprovedBanner = isNotApproved;

    // Approval banner shows on previous versions that are neither NotApproved nor Withdrawn
    const showApprovalBanner = !showNotApprovedBanner && !isWithdrawn && !isProvided && (!isLatest || isApproved);

    // Revision required only if not in a terminal state. The IPD is approved or
    // not, and the Revised Application is accepted or not, never revised, so
    // neither shows this banner whatever its status or update requests.
    const isDecisionPackage =
      submissionPackage.type.name === SubmissionPackageType.IPD ||
      submissionPackage.type.name === SubmissionPackageType.REVISED_APPLICATION;
    const showRevisionRequiredBanner =
      isRevisionRequired && !showApprovalBanner && !isDecisionPackage;

    // Submission confirmation: shown when submitted, no pending doc changes,
    // and no terminal/revision banners apply
    const showSubmissionConfirmation =
      Boolean(submissionPackage.submitted_on) &&
      !hasUpdatedItems &&
      !showApprovalBanner &&
      !showNotApprovedBanner &&
      !showRevisionRequiredBanner &&
      !isWithdrawn;

    return {
      showSubmissionConfirmation,
      showApprovalBanner,
      showNotApprovedBanner,
      showRevisionRequiredBanner,
      contactEmail,
    };
  }, [submissionPackage, packageVersions, hasUpdatedItems, isRevisionRequired]);
}
