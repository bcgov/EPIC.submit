import { describe, it, expect, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PackageStatus, NonCanonicalPackageStatus } from "@/models/Package";
import PackageStatusChip from "./index";

// Expose the theme passed to the shared StatusChip so we can assert the
// one-meaning color system without depending on rendered CSS.
vi.mock("@/components/Shared/StatusChip", () => ({
  StatusChip: ({
    label,
    theme,
    customColors,
  }: {
    label: string;
    theme?: string;
    customColors?: { border?: string; background?: string };
  }) => (
    <span
      data-testid="status-chip"
      data-theme={theme}
      data-border={customColors?.border}
      data-background={customColors?.background}
    >
      {label}
    </span>
  ),
}));

const themeFor = (status: PackageStatus | NonCanonicalPackageStatus) => {
  render(<PackageStatusChip status={status} />);
  const theme = screen.getByTestId("status-chip").getAttribute("data-theme");
  cleanup();
  return theme;
};

describe("PackageStatusChip color system", () => {
  it.each([
    "NEW_SUBMISSION",
    "RESUBMITTED",
    "UPDATED",
    "AWAITING_MANAGER_APPROVAL",
    "READY_FOR_ACKNOWLEDGEMENT",
    "READY_FOR_APPROVAL",
  ] as const)("maps %s to the purple theme", (status) => {
    expect(themeFor(status)).toBe("purple");
  });

  it("renders Ready for Acknowledgement with its own purple palette", () => {
    render(<PackageStatusChip status="READY_FOR_ACKNOWLEDGEMENT" />);
    const chip = screen.getByTestId("status-chip");
    expect(chip).toHaveTextContent("Ready for Acknowledgement");
    expect(chip).toHaveAttribute("data-border", "#6a54a3");
    expect(chip).toHaveAttribute("data-background", "#DAD4E8");
  });

  it("maps the entity New badge to the teal (decision) theme", () => {
    expect(themeFor("NEW")).toBe("decision");
  });

  it("maps In Progress to the yellow (warning) family", () => {
    expect(themeFor("IN_PROGRESS")).toBe("warning");
  });

  it("maps Withdrawn to the yellow (warning) family", () => {
    expect(themeFor("WITHDRAWN")).toBe("warning");
  });

  it.each([
    "UPDATE_REQUESTED",
    "REVISION_REQUIRED",
    "REVISION_REQUESTED",
  ] as const)("keeps %s on the orange theme for holder action", (status) => {
    expect(themeFor(status)).toBe("orange");
  });

  it("maps Uploaded by EAO to the neutral (grey) theme", () => {
    expect(themeFor("UPLOADED_BY_EAO")).toBe("neutral");
  });

  it("renders the resolved label for a status", () => {
    render(<PackageStatusChip status="RESUBMITTED" />);
    expect(screen.getByText("Resubmitted")).toBeInTheDocument();
  });
  it("maps Not Accepted to the red (danger) theme and labels it", () => {
    expect(themeFor("NOT_ACCEPTED")).toBe("danger");
    render(<PackageStatusChip status="NOT_ACCEPTED" />);
    expect(screen.getByText("Not Accepted")).toBeInTheDocument();
  });
  it("maps Accepted to the green (success) theme", () => {
    expect(themeFor("ACCEPTED")).toBe("success");
  });
});
