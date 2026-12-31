import { ComponentType } from "react";
import {
  SUBMISSION_ITEM_TYPE,
  SubmissionItemMethod,
  SubmissionItem as TypeSubmissionItem,
} from "@/models/SubmissionItem";
import { ManagementPlanSubmissionStaffView } from "@/components/App/SubmissionItem/ManagementPlanSubmission/ManagementPlanStaffView";
import { ConsultationRecordStaffView } from "@/components/App/SubmissionItem/ConsultationRecord/ConsultationRecordStaffView";
import { ContactInformationStaffView } from "@/components/App/SubmissionItem/ContactInformation/ContactInformationStaffView";
import { IEMStaffView } from "@/components/App/SubmissionItem/IEMSubmission/IEMStaffView";
import { GeoSpatialStaffView } from "@/components/App/SubmissionItem/GeoSpatialInformation/GeoSpatialStaffView";
import { ConfiguredUploadStaffView } from "@/components/App/SubmissionItem/ConfiguredUpload/ConfiguredUploadStaffView";

type ItemFormProps = {
  submissionItem: TypeSubmissionItem;
};

/**
 * Item types with their own staff component, keyed by item type name. Every other document
 * upload item type renders from its saved upload configuration.
 */
const customStaffFormMap: Partial<Record<string, ComponentType>> = {
  [SUBMISSION_ITEM_TYPE.CONTACT_INFORMATION]: ContactInformationStaffView,
  [SUBMISSION_ITEM_TYPE.MANAGEMENT_PLAN]: ManagementPlanSubmissionStaffView,
  [SUBMISSION_ITEM_TYPE.CONSULTATION_RECORD]: ConsultationRecordStaffView,
  [SUBMISSION_ITEM_TYPE.IEM]: IEMStaffView,
  [SUBMISSION_ITEM_TYPE.GEOSPATIAL_INFORMATION]: GeoSpatialStaffView,
};

export const StaffItemForm = ({ submissionItem }: ItemFormProps) => {
  const Component = customStaffFormMap[submissionItem.type.name];
  if (Component) return <Component />;
  if (
    submissionItem.type.submission_method === SubmissionItemMethod.DOCUMENT_UPLOAD
  ) {
    return <ConfiguredUploadStaffView submissionItem={submissionItem} />;
  }
  return <></>;
};
