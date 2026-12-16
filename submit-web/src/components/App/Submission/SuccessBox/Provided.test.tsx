import { render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { SubmissionPackageType } from "@/models/Package";
import { SubmissionSuccessBox } from "./index";

it.each([
  [SubmissionPackageType.MANAGEMENT_PLAN, "plan"],
  [SubmissionPackageType.IEM, "IEM ToE"],
] as const)("names the provided %s in the proponent message", (name, subject) => {
  render(
    <SubmissionSuccessBox
      submissionPackageType={{ id: 1, name, versioning_enabled: true, mandatory: true }}
      isProvided
    />,
  );
  expect(screen.getByText(`This ${subject} has been provided to the EAO.`)).toBeVisible();
});
