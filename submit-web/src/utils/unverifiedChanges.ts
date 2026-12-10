import { SubmissionPackage } from "@/models/Package";
import { SUBMISSION_STATUS, SUBMISSION_TYPE } from "@/models/Submission";
import { getSubmissionItemLabel } from "@/utils";
import { GIS_ITEM_TYPE_NAME } from "@/utils/constants";

export type UnverifiedChangeBadge = "NEW_DOCUMENT" | "NEW_VERSION";

export type UnverifiedChange = {
  submissionId: number;
  sectionName: string;
  fileName: string;
  badge: UnverifiedChangeBadge;
  isGeospatial: boolean;
};

/**
 * Lists the documents that show "New Document" or "New Version" and have not
 * been verified yet. Mirrors useIsNewDocument / useIsNewVersion: a flagged
 * (is_updated) document with minor_version === 1 is a new document, and one
 * with minor_version > 1 is a replacement. Only documents waiting for review
 * (SUBMITTED) are listed, and virus-rejected files are left out because they
 * cannot be verified.
 *
 * Only work-related packages have document verification, so other package
 * types always return an empty list.
 */
export function getUnverifiedChanges(
  submissionPackage?: SubmissionPackage,
): UnverifiedChange[] {
  if (!submissionPackage?.account_project_work) return [];

  return (submissionPackage.items ?? []).flatMap((item) =>
    (item.submissions ?? [])
      .filter(
        (submission) =>
          submission.type === SUBMISSION_TYPE.DOCUMENT &&
          submission.is_updated &&
          submission.status === SUBMISSION_STATUS.SUBMITTED &&
          !submission.submitted_document?.is_virus_rejected,
      )
      .map<UnverifiedChange>((submission) => ({
        submissionId: submission.id,
        sectionName: getSubmissionItemLabel(item.type?.name),
        fileName: submission.submitted_document?.name ?? "",
        badge: submission.minor_version > 1 ? "NEW_VERSION" : "NEW_DOCUMENT",
        isGeospatial: item.type?.name === GIS_ITEM_TYPE_NAME,
      })),
  );
}
