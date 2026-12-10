import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProponentItemForm, ProponentItemUpdateForm } from "./ProponentItemForm";
import { StaffItemForm } from "./StaffItemForm";
import {
  SUBMISSION_ITEM_TYPE,
  SubmissionItem,
  SubmissionItemMethod,
} from "@/models/SubmissionItem";

vi.mock("@/components/App/SubmissionItem/ConfiguredUpload/ConfiguredUploadProponentView", () => ({
  ConfiguredUploadProponentView: () => <div>configured-create</div>,
}));
vi.mock("@/components/App/SubmissionItem/ConfiguredUpload/ConfiguredUploadUpdateForm", () => ({
  ConfiguredUploadUpdateForm: () => <div>configured-update</div>,
}));
vi.mock("@/components/App/SubmissionItem/ConfiguredUpload/ConfiguredUploadStaffView", () => ({
  ConfiguredUploadStaffView: () => <div>configured-staff</div>,
}));
vi.mock("@/components/App/SubmissionItem/GeoSpatialInformation/GeoSpatialProponentView", () => ({
  GeoSpatialProponentView: () => <div>geo-create</div>,
}));
vi.mock("@/components/App/SubmissionItem/GeoSpatialInformation/GeoSpatialUpdateForm", () => ({
  GeoSpatialUpdateForm: () => <div>geo-update</div>,
}));
vi.mock("@/components/App/SubmissionItem/GeoSpatialInformation/GeoSpatialStaffView", () => ({
  GeoSpatialStaffView: () => <div>geo-staff</div>,
}));
vi.mock("@/components/App/SubmissionItem/ConsultationRecord/ConsultationRecordProponentView", () => ({
  ConsultationRecordProponentView: () => <div>cr-create</div>,
}));
vi.mock("@/components/App/SubmissionItem/ConsultationRecord/ConsultationRecordUpdateForm", () => ({
  ConsultationRecordUpdateForm: () => <div>cr-update</div>,
}));
vi.mock("@/components/App/SubmissionItem/ConsultationRecord/ConsultationRecordStaffView", () => ({
  ConsultationRecordStaffView: () => <div>cr-staff</div>,
}));
vi.mock("@/components/App/SubmissionItem/ContactInformation/ContactInformationEntityView", () => ({
  ContactInformationEntityView: () => <div>contact-entity</div>,
}));
vi.mock("@/components/App/SubmissionItem/ContactInformation/ContactInformationStaffView", () => ({
  ContactInformationStaffView: () => <div>contact-staff</div>,
}));
vi.mock("@/components/App/SubmissionItem/IEMSubmission/IEMProponentView", () => ({
  IemSubmissionProponentView: () => <div>iem-create</div>,
}));
vi.mock("@/components/App/SubmissionItem/IEMSubmission/IEMUpdateForm", () => ({
  IEMUpdateForm: () => <div>iem-update</div>,
}));
vi.mock("@/components/App/SubmissionItem/IEMSubmission/IEMStaffView", () => ({
  IEMStaffView: () => <div>iem-staff</div>,
}));
vi.mock("@/components/App/SubmissionItem/ManagementPlanSubmission/ManagementPlanProponentView", () => ({
  ManagementPlanSubmissionProponentView: () => <div>mp-create</div>,
}));
vi.mock("@/components/App/SubmissionItem/ManagementPlanSubmission/ManagementPlanUpdateForm", () => ({
  ManagementPlanUpdateForm: () => <div>mp-update</div>,
}));
vi.mock("@/components/App/SubmissionItem/ManagementPlanSubmission/ManagementPlanStaffView", () => ({
  ManagementPlanSubmissionStaffView: () => <div>mp-staff</div>,
}));

const makeItem = (name: string, method = SubmissionItemMethod.DOCUMENT_UPLOAD) =>
  ({ type: { id: 1, name, submission_method: method } }) as unknown as SubmissionItem;

describe("item form routing", () => {
  it.each([
    ["Initial Project Description"],
    ["Engagement Plan"],
    ["Upload Files/Documents"],
    ["A Brand New Item Type"],
  ])("renders %s from its upload configuration", (name) => {
    const item = makeItem(name);

    const { unmount } = render(<ProponentItemForm submissionItem={item} />);
    expect(screen.getByText("configured-create")).toBeInTheDocument();
    unmount();

    const update = render(<ProponentItemUpdateForm submissionItem={item} />);
    expect(screen.getByText("configured-update")).toBeInTheDocument();
    update.unmount();

    render(<StaffItemForm submissionItem={item} />);
    expect(screen.getByText("configured-staff")).toBeInTheDocument();
  });

  it("keeps the Geospatial components", () => {
    const item = makeItem(SUBMISSION_ITEM_TYPE.GEOSPATIAL_INFORMATION);

    const create = render(<ProponentItemForm submissionItem={item} />);
    expect(screen.getByText("geo-create")).toBeInTheDocument();
    create.unmount();

    const update = render(<ProponentItemUpdateForm submissionItem={item} />);
    expect(screen.getByText("geo-update")).toBeInTheDocument();
    update.unmount();

    render(<StaffItemForm submissionItem={item} />);
    expect(screen.getByText("geo-staff")).toBeInTheDocument();
  });

  it("keeps the Management Plan, IEM and Consultation Record components", () => {
    const mp = render(
      <ProponentItemForm submissionItem={makeItem(SUBMISSION_ITEM_TYPE.MANAGEMENT_PLAN)} />,
    );
    expect(screen.getByText("mp-create")).toBeInTheDocument();
    mp.unmount();

    const iem = render(
      <ProponentItemUpdateForm submissionItem={makeItem(SUBMISSION_ITEM_TYPE.IEM)} />,
    );
    expect(screen.getByText("iem-update")).toBeInTheDocument();
    iem.unmount();

    render(
      <StaffItemForm submissionItem={makeItem(SUBMISSION_ITEM_TYPE.CONSULTATION_RECORD)} />,
    );
    expect(screen.getByText("cr-staff")).toBeInTheDocument();
  });

  it("renders the Early Engagement Checklist from its upload configuration", () => {
    const item = makeItem(SUBMISSION_ITEM_TYPE.EARLY_ENGAGEMENT_CHECKLIST);

    const create = render(<ProponentItemForm submissionItem={item} />);
    expect(screen.getByText("configured-create")).toBeInTheDocument();
    create.unmount();

    const update = render(<ProponentItemUpdateForm submissionItem={item} />);
    expect(screen.getByText("configured-update")).toBeInTheDocument();
    update.unmount();

    render(<StaffItemForm submissionItem={item} />);
    expect(screen.getByText("configured-staff")).toBeInTheDocument();
  });
  it("renders nothing for a form submission item type without a component", () => {
    const item = makeItem("Some Form", SubmissionItemMethod.FORM_SUBMISSION);

    const { container } = render(<ProponentItemForm submissionItem={item} />);

    expect(container).toBeEmptyDOMElement();
  });
});
