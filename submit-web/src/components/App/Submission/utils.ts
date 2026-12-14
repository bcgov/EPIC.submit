import { PackageType, SubmissionPackage, SubmissionPackageMeta } from "@/models/Package";
import {
  SUBMISSION_ITEM_STATUS,
  SUBMISSION_SORT_ORDER,
  SUBMISSION_TYPE,
  Submission,
  SubmissionItemStatus,
} from "@/models/Submission";
import { MISSING_SECTION_FILE_MESSAGE } from "./messages";

export { orderDocumentsBySortOrder } from "@/utils/submissionDocuments";

/** Whether the item is labelled "(optional)": the package type does not require it. */
export const isOptionalSubmissionItem = (item: { is_required?: boolean }) =>
  item.is_required === false;
export const isOfficialMainPackage = (
  type: Pick<PackageType, "mandatory">,
): boolean => type.mandatory;

export const getMissingMainDocumentMessage = (
  item: {
    type: { name: string; submission_method?: string };
    is_required?: boolean;
    submissions?: Submission[];
  },
) => {
  if (
    item.is_required === false ||
    item.type.submission_method !== "DOCUMENT_UPLOAD"
  ) {
    return undefined;
  }

  const hasMainDocument = (item.submissions ?? []).some(
    (submission) =>
      submission.type === SUBMISSION_TYPE.DOCUMENT &&
      submission.sort_order === SUBMISSION_SORT_ORDER.MAIN_DOCUMENT,
  );
  if (hasMainDocument) return undefined;

  return MISSING_SECTION_FILE_MESSAGE;
};

export const isSubmissionItemReadyToSubmit = ({
  submissionItem,
  submissionPackage,
}: {
  submissionPackage: SubmissionPackage;
  submissionItem: {
    id: number;
    status: SubmissionItemStatus;
    type: {
      id: number;
      name: string;
      submission_method: string;
    };
    is_required?: boolean;
    submissions?: Submission[];
  };
}) => {
  if (getMissingMainDocumentMessage(submissionItem)) {
    return false;
  }
  if (
    submissionPackage.submitted_on &&
    submissionPackage.update_requests.length > 0
  ) {
    return true;
  }
  // If item is optional (not required), it's always ready
  if (submissionItem.is_required === false) {
    return true;
  }
  
  // Required items must be completed or submitted
  const isSubmissionItemCompleted =
    submissionItem.status === SUBMISSION_ITEM_STATUS.COMPLETED.value ||
    submissionItem.status === SUBMISSION_ITEM_STATUS.SUBMITTED.value;
  return isSubmissionItemCompleted;
};

export const getConditionFromPackageMeta = (
  submissionPackageMeta: SubmissionPackageMeta,
) => {
  const condition = submissionPackageMeta?.main_condition;

  return condition;
};
