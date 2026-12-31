import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DocumentTableHead from "./DocumentTableHead";

const renderHead = () =>
  render(
    <table>
      <DocumentTableHead />
    </table>,
  );

describe("DocumentTableHead", () => {
  it("labels the phase column 'Submitted for'", () => {
    renderHead();

    expect(
      screen.getByRole("columnheader", { name: "Submitted for" }),
    ).toBeInTheDocument();
  });

  it("no longer has a 'Phase' column header", () => {
    renderHead();

    expect(
      screen.queryByRole("columnheader", { name: "Phase" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the other column headers", () => {
    renderHead();

    ["Submission Name", "Work", "Version", "Submission Date", "Status"].forEach(
      (name) =>
        expect(screen.getByRole("columnheader", { name })).toBeInTheDocument(),
    );
  });
});
