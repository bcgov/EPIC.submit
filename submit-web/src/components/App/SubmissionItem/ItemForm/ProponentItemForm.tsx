import { ReactElement } from "react";
import { ConfiguredUploadProponentView } from "@/components/App/SubmissionItem/ConfiguredUpload/ConfiguredUploadProponentView";
import { ConfiguredUploadUpdateForm } from "@/components/App/SubmissionItem/ConfiguredUpload/ConfiguredUploadUpdateForm";
import { ConsultationRecordProponentView } from "@/components/App/SubmissionItem/ConsultationRecord/ConsultationRecordProponentView";
import { ConsultationRecordUpdateForm } from "@/components/App/SubmissionItem/ConsultationRecord/ConsultationRecordUpdateForm";
import { ContactInformationEntityView } from "@/components/App/SubmissionItem/ContactInformation/ContactInformationEntityView";
import { GeoSpatialProponentView } from "@/components/App/SubmissionItem/GeoSpatialInformation/GeoSpatialProponentView";
import { GeoSpatialUpdateForm } from "@/components/App/SubmissionItem/GeoSpatialInformation/GeoSpatialUpdateForm";
import { IemSubmissionProponentView } from "@/components/App/SubmissionItem/IEMSubmission/IEMProponentView";
import { IEMUpdateForm } from "@/components/App/SubmissionItem/IEMSubmission/IEMUpdateForm";
import { ManagementPlanSubmissionProponentView } from "@/components/App/SubmissionItem/ManagementPlanSubmission/ManagementPlanProponentView";
import { ManagementPlanUpdateForm } from "@/components/App/SubmissionItem/ManagementPlanSubmission/ManagementPlanUpdateForm";
import {
  SubmissionItem as TypeSubmissionItem,
  SubmissionItemMethod,
  SUBMISSION_ITEM_TYPE,
} from "@/models/SubmissionItem";

type ItemFormProps = {
  submissionItem: TypeSubmissionItem;
};

type ItemFormRenderer = (submissionItem: TypeSubmissionItem) => ReactElement;

/**
 * Item types with their own component, keyed by item type name. Every other document upload
 * item type renders from its saved upload configuration. Register a component here when an
 * item type needs more than the configured upload (for example Geospatial processing).
 */
const customCreateFormMap: Partial<Record<string, ItemFormRenderer>> = {
  [SUBMISSION_ITEM_TYPE.CONTACT_INFORMATION]: () => <ContactInformationEntityView />,
  [SUBMISSION_ITEM_TYPE.MANAGEMENT_PLAN]: () => (
    <ManagementPlanSubmissionProponentView />
  ),
  [SUBMISSION_ITEM_TYPE.CONSULTATION_RECORD]: () => (
    <ConsultationRecordProponentView />
  ),
  [SUBMISSION_ITEM_TYPE.IEM]: () => <IemSubmissionProponentView />,
  [SUBMISSION_ITEM_TYPE.GEOSPATIAL_INFORMATION]: () => <GeoSpatialProponentView />,
};

export const ProponentItemForm = ({ submissionItem }: ItemFormProps) => {
  const render = customCreateFormMap[submissionItem.type.name];
  if (render) return render(submissionItem);
  if (
    submissionItem.type.submission_method === SubmissionItemMethod.DOCUMENT_UPLOAD
  ) {
    return <ConfiguredUploadProponentView submissionItem={submissionItem} />;
  }
  return <></>;
};

const customUpdateFormMap: Partial<Record<string, ItemFormRenderer>> = {
  [SUBMISSION_ITEM_TYPE.CONSULTATION_RECORD]: () => <ConsultationRecordUpdateForm />,
  [SUBMISSION_ITEM_TYPE.MANAGEMENT_PLAN]: () => <ManagementPlanUpdateForm />,
  [SUBMISSION_ITEM_TYPE.CONTACT_INFORMATION]: () => <ContactInformationEntityView />,
  [SUBMISSION_ITEM_TYPE.IEM]: () => <IEMUpdateForm />,
  [SUBMISSION_ITEM_TYPE.GEOSPATIAL_INFORMATION]: () => <GeoSpatialUpdateForm />,
};

export const ProponentItemUpdateForm = ({ submissionItem }: ItemFormProps) => {
  const render = customUpdateFormMap[submissionItem.type.name];
  if (render) return render(submissionItem);
  if (
    submissionItem.type.submission_method === SubmissionItemMethod.DOCUMENT_UPLOAD
  ) {
    return <ConfiguredUploadUpdateForm submissionItem={submissionItem} />;
  }
  return <></>;
};
