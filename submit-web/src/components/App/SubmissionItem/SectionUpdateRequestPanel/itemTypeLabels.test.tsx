import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PendingRequestCollapsible } from "./PendingRequestCollapsible";
import { UpdateRequestAccordion } from "./UpdateRequestAccordion";
import OpenUpdateRequestsAlertModal from "@/components/App/Submission/Modals/OpenUpdateRequestsAlertModal";
import AcknowledgeSubmissionModal from "@/components/App/Submission/Modals/AcknowledgeSubmissionModal";
import { UnaddressedSectionsModal } from "@/components/App/Submission/Modals/UnaddressedSectionsModal";

// SUBMIT-1097: the raw DB type name must not reach users in the update-request flow.
const RAW = "Upload Files/Documents";
const LABEL = "Files/Documents";

describe("update-request flow shows the section label, not the DB type name", () => {
  it("pending request header and note placeholder", () => {
    render(
      <PendingRequestCollapsible
        request={{ itemTypeId: 9, itemTypeName: RAW, reason: "" }}
        onRemove={vi.fn()}
        onUpdateNote={vi.fn()}
        expanded
        onToggle={vi.fn()}
      />,
    );

    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(
        `Describe what needs to be updated or added for ${LABEL}...`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(RAW)).not.toBeInTheDocument();
  });

  it("sent/previous request accordion header", () => {
    render(
      <UpdateRequestAccordion
        itemTypeName={RAW}
        expanded={false}
        onToggle={vi.fn()}
        reason="Please fix"
        createdBy="Staff"
        createdDate="2026-11-10"
      />,
    );

    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(screen.queryByText(RAW)).not.toBeInTheDocument();
  });

  it("staff open-requests alert list", () => {
    render(
      <OpenUpdateRequestsAlertModal
        onClose={vi.fn()}
        openRequestSectionNames={[RAW]}
      />,
    );

    expect(screen.getByText(LABEL, { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(RAW, { exact: false })).not.toBeInTheDocument();
  });

  it("staff acknowledge modal open-requests list", () => {
    render(
      <AcknowledgeSubmissionModal
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        hasOpenUpdateRequests
        openRequestSectionNames={[RAW]}
      />,
    );

    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(screen.queryByText(RAW, { exact: false })).not.toBeInTheDocument();
  });

  it("proponent unaddressed-sections modal", () => {
    render(
      <UnaddressedSectionsModal
        open
        sections={[{ itemTypeId: 9, itemTypeName: RAW }]}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        `We noticed ${LABEL} hasn't been updated yet. Do you still want to submit your package to the EAO?`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(RAW, { exact: false })).not.toBeInTheDocument();
  });

  it("proponent unaddressed-sections modal with several sections", () => {
    render(
      <UnaddressedSectionsModal
        open
        sections={[
          { itemTypeId: 9, itemTypeName: RAW },
          { itemTypeId: 4, itemTypeName: "Geospatial Information" },
        ]}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        `We noticed ${LABEL} and Geospatial Information haven't been updated yet. Do you still want to submit your package to the EAO?`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(RAW, { exact: false })).not.toBeInTheDocument();
  });
});
