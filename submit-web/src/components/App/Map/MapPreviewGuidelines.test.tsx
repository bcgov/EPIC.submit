import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MapPreviewGuidelines } from "./MapPreviewGuidelines";

vi.mock("@/components/App/SubmissionItem/GeoSpatialInformation/constants", () => ({
  geoDocURL: "https://example.com/spatial-guideline.pdf",
}));

describe("MapPreviewGuidelines", () => {
  it("links to the Spatial Data Submission Guideline in a new tab", () => {
    render(<MapPreviewGuidelines />);

    const link = screen.getByRole("link", { name: "Spatial Data Submission Guideline" });
    expect(link).toHaveAttribute("href", "https://example.com/spatial-guideline.pdf");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("asks the proponent to review the guideline and re-upload", () => {
    render(<MapPreviewGuidelines />);

    expect(screen.getByText(/Please review this document and re-upload\./)).toBeInTheDocument();
    expect(screen.queryByText(/file templates/)).toBeNull();
  });
});
