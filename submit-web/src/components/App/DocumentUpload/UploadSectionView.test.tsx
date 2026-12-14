import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { UploadSectionView } from "./UploadSectionView";

const baseProps = {
  heading: "Upload Report",
  acceptedFileTypes: ["pdf", "docx"],
  maxFileSizeMb: 250,
};

describe("UploadSectionView", () => {
  it("renders the heading, the dropzone and the caption", () => {
    render(
      <UploadSectionView {...baseProps}>
        <div>dropzone</div>
      </UploadSectionView>,
    );

    expect(screen.getByText("Upload Report")).toBeInTheDocument();
    expect(screen.getByText("dropzone")).toBeInTheDocument();
    expect(
      screen.getByText("Accepted file types: pdf, docx. Max file size: 250 MB."),
    ).toBeInTheDocument();
  });

  it("keeps the line breaks of a multi-line description", () => {
    render(
      <UploadSectionView {...baseProps} description={"First.\nSecond."}>
        <div />
      </UploadSectionView>,
    );

    const description = screen.getByText(/First\./);
    expect(description.textContent).toBe("First.\nSecond.");
    expect(description).toHaveStyle({ whiteSpace: "pre-line" });
  });

  it("shows the fallback helper text only when there is no description", () => {
    const { rerender } = render(
      <UploadSectionView {...baseProps} fallbackHelperText={<p>fallback text</p>}>
        <div />
      </UploadSectionView>,
    );
    expect(screen.getByText("fallback text")).toBeInTheDocument();

    rerender(
      <UploadSectionView
        {...baseProps}
        description="Real description"
        fallbackHelperText={<p>fallback text</p>}
      >
        <div />
      </UploadSectionView>,
    );
    expect(screen.queryByText("fallback text")).toBeNull();
    expect(screen.getByText("Real description")).toBeInTheDocument();
  });

  it("renders the header action next to the heading", () => {
    render(
      <UploadSectionView {...baseProps} headerAction={<button>Request Update</button>}>
        <div />
      </UploadSectionView>,
    );

    expect(screen.getByRole("button", { name: "Request Update" })).toBeInTheDocument();
  });

  it("shows the error message only when one is given", () => {
    const { rerender } = render(
      <UploadSectionView {...baseProps}>
        <div />
      </UploadSectionView>,
    );
    expect(screen.queryByText("Please upload a document.")).toBeNull();

    rerender(
      <UploadSectionView {...baseProps} errorMessage="Please upload a document.">
        <div />
      </UploadSectionView>,
    );
    expect(screen.getByText("Please upload a document.")).toBeInTheDocument();
  });
});
