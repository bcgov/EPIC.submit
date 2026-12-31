import { S3_FOLDER } from "@/models/documentUploadConfig";
import { SUBMISSION_ITEM_TYPE } from "@/models/SubmissionItem";
import { UploadConfig } from "@/models/PackageTypeAdmin";

const SUPPORTING_DESCRIPTION = "e.g. table of proposed changes, table of concordance";

/**
 * Upload layouts that are coded in the proponent and update forms. They are shown read-only in the
 * configuration UI; keep them in step with IEMProponentView, ManagementPlanProponentView and ConsultationRecordProponentView.
 */
export const BUILT_IN_UPLOAD_LAYOUTS: Record<string, UploadConfig> = {
  [SUBMISSION_ITEM_TYPE.MANAGEMENT_PLAN]: {
    kind: "document_upload",
    sections: [
      {
        role: "main",
        label: "Management Plan/IEM Terms of Engagement",
        folder: S3_FOLDER.MANAGEMENT_PLANS.value,
        max_files: 1,
        max_files_message:
          "You can only submit one Management Plan/IEM Terms of Engagement per submission. Please add supporting documents in the section below.",
      },
      {
        role: "supporting",
        label: "Supporting Documents",
        description: SUPPORTING_DESCRIPTION,
        folder: S3_FOLDER.SUPPORTING_DOCUMENTS.value,
      },
    ],
  },
  [SUBMISSION_ITEM_TYPE.CONSULTATION_RECORD]: {
    kind: "document_upload",
    sections: [
      {
        role: "main",
        label: "Consultation Record(s)",
        description: "Including Comment Tracker",
        folder: S3_FOLDER.CONSULTATION_RECORDS.value,
      },
    ],
  },
  [SUBMISSION_ITEM_TYPE.IEM]: {
    kind: "document_upload",
    sections: [
      {
        role: "main",
        label: "Independent Environmental Monitor Terms of Engagement",
        folder: S3_FOLDER.IEMS.value,
        max_files: 1,
      },
      {
        role: "supporting",
        label: "Supporting Documents",
        description: SUPPORTING_DESCRIPTION,
        folder: S3_FOLDER.SUPPORTING_DOCUMENTS.value,
      },
    ],
  },
};