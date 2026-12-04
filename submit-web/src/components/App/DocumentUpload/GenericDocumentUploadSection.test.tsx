import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FormProvider, useForm } from "react-hook-form";
import { Accept } from "react-dropzone";
import {
  GenericDocumentUploadSection,
  UploadSectionConfig,
} from "./GenericDocumentUploadSection";
import { S3_FOLDER } from "@/models/documentUploadConfig";
import { QUERY_KEY } from "@/hooks/api/constants";
import { getAccountProjectQueryOptions } from "@/hooks/api/useProjects";
import {
  NOT_PASSWORD_PROTECTED_UPLOAD_HELPER_TEXT,
  PDF_ONLY_UPLOAD_HELPER_TEXT,
} from "@/utils/constants";

vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ submissionId: "7", projectId: "3" }),
  Navigate: () => null,
}));
vi.mock("@/components/App/DocumentUpload/DocumentTable", () => ({
  default: ({ header }: { header: string }) => (
    <div data-testid="table-header">{header}</div>
  ),
}));
vi.mock("@/components/Shared/ControlledFormFields/ControlledFileUpload", () => ({
  ControlledFileUpload: ({ name, accept }: { name: string; accept: Accept }) => (
    <div data-testid={`dropzone-${name}`}>
      {Object.values(accept).flat().sort().join(",")}
    </div>
  ),
}));

const TRACKED_CHANGES = "Any proposed changes must be in tracked changes.";

function renderSections(sections: UploadSectionConfig[]) {
  const queryClient = new QueryClient();
  queryClient.setQueryData([QUERY_KEY.SUBMISSION_ITEM, 7], { submissions: [] });
  queryClient.setQueryData(getAccountProjectQueryOptions(3).queryKey, {
    project: { name: "Test Project" },
  } as never);

  function Harness() {
    const methods = useForm();
    return (
      <FormProvider {...methods}>
        <GenericDocumentUploadSection sections={sections} />
      </FormProvider>
    );
  }
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness />
    </QueryClientProvider>,
  );
}

const sectionOf = (label: string) =>
  screen.getByText(`Upload ${label}`).closest(".MuiGrid-root") as HTMLElement;

describe("GenericDocumentUploadSection", () => {
  it("uses tableHeader for the table and label for the section header", () => {
    renderSections([
      {
        name: "uploadDocuments",
        label: "your Early Engagement Checklist",
        tableHeader: "Early Engagement Checklist",
        destination: S3_FOLDER.UPLOAD_DOCUMENTS,
      },
    ]);

    expect(
      screen.getByText("Upload your Early Engagement Checklist"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("table-header")).toHaveTextContent(
      /^Early Engagement Checklist$/,
    );
  });

  it("falls back to label when tableHeader is not set", () => {
    renderSections([
      {
        name: "uploadDocuments",
        label: "your documents",
        destination: S3_FOLDER.UPLOAD_DOCUMENTS,
      },
    ]);

    expect(screen.getByTestId("table-header")).toHaveTextContent(
      /^your documents$/,
    );
  });
});

describe("GenericDocumentUploadSection on an EA package", () => {
  const ipdSections: UploadSectionConfig[] = [
    {
      name: "ipd",
      label: "Initial Project Description",
      destination: S3_FOLDER.IPDS,
      description: PDF_ONLY_UPLOAD_HELPER_TEXT,
    },
    {
      name: "supportingIpd",
      label: "Supporting Documents",
      destination: S3_FOLDER.IPD_SUPPORTING_DOCUMENTS,
      description: NOT_PASSWORD_PROTECTED_UPLOAD_HELPER_TEXT,
    },
  ];

  it("applies and shows each area's own file types", () => {
    renderSections(ipdSections);

    const main = sectionOf("Initial Project Description");
    expect(
      within(main).getByText("Accepted file types: pdf. Max file size: 500 MB."),
    ).toBeInTheDocument();
    expect(within(main).getByTestId("dropzone-ipd")).toHaveTextContent(
      /^\.pdf$/,
    );

    const supporting = sectionOf("Supporting Documents");
    expect(
      within(supporting).getByText(
        "Accepted file types: pdf, doc, docx, xls, xlsx. Max file size: 500 MB.",
      ),
    ).toBeInTheDocument();
    expect(
      within(supporting).getByTestId("dropzone-supportingIpd"),
    ).toHaveTextContent(/^\.doc,\.docx,\.pdf,\.xls,\.xlsx$/);
  });

  it("shows each area's helper text without the tracked changes line", () => {
    renderSections(ipdSections);

    expect(
      within(sectionOf("Initial Project Description")).getByText(
        PDF_ONLY_UPLOAD_HELPER_TEXT,
      ),
    ).toBeInTheDocument();
    expect(
      within(sectionOf("Supporting Documents")).getByText(
        NOT_PASSWORD_PROTECTED_UPLOAD_HELPER_TEXT,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(TRACKED_CHANGES)).not.toBeInTheDocument();
  });
});

describe("GenericDocumentUploadSection on a Management Plan package", () => {
  it("keeps today's file types, helper text and tracked changes line", () => {
    renderSections([
      {
        name: "managementPlans",
        label: "Management Plan/IEM Terms of Engagement",
        destination: S3_FOLDER.MANAGEMENT_PLANS,
      },
    ]);

    expect(screen.getByText(PDF_ONLY_UPLOAD_HELPER_TEXT)).toBeInTheDocument();
    expect(screen.getByText(TRACKED_CHANGES)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Accepted file types: pdf, doc, docx, xls, xlsx. Max file size: 500 MB.",
      ),
    ).toBeInTheDocument();
  });
});
