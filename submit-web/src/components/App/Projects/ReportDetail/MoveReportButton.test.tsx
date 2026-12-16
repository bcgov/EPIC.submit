import ModalProvider from "@/components/Shared/Modals/ModalProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { SubmissionPackage } from "@/models/Package";
import { submitRequest } from "@/utils/axiosUtils";
import { MoveReportButton } from "./MoveReportButton";

vi.mock("@/utils/axiosUtils", () => ({ submitRequest: vi.fn() }));
vi.mock("@/components/Shared/Snackbar/snackbarStore", () => ({
  notify: { success: vi.fn() },
}));

it("moves one filing to the selected obligation and lists the same condition first", async () => {
  const user = userEvent.setup();
  const packages = [
    {
      id: 90,
      project_report: {
        condition_number: 140,
        phase: "Closure",
        display_name: "Other",
      },
    },
    {
      id: 80,
      project_report: {
        condition_number: 14,
        condition_subsection: "3",
        phase: "Operations",
        display_name: "Dust",
      },
    },
    {
      id: 70,
      project_report: {
        condition_number: 14,
        condition_subsection: "3",
        phase: "Construction",
        display_name: "Dust",
      },
    },
    { id: 60, is_other_reports: true },
  ] as SubmissionPackage[];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ModalProvider />
      <MoveReportButton
        projectId={123}
        group={{
          id: 901,
          report_name: "Dust",
          phase: "Construction",
          condition_reference: "14.3(b)",
          submitted_on: "2026-01-01",
        }}
        count={2}
        packages={packages}
      />
    </QueryClientProvider>,
  );
  await user.click(
    await screen.findByRole("button", {
      name: "Move Dust to a report package",
    }),
  );
  expect(screen.getByRole("dialog")).toHaveTextContent("Dust (2 documents)");
  const matches = within(
    screen.getByRole("group", { name: "Condition 14" }),
  ).getAllByRole("option");
  expect(matches.map((option) => option.textContent)).toEqual([
    "14.3 Dust: Construction",
    "14.3 Dust: Operations",
  ]);
  await user.click(screen.getByRole("button", { name: "Move Submission" }));
  expect(screen.getByRole("combobox")).toHaveAccessibleDescription(
    "Select a report package.",
  );
  const cancel = screen.getByRole("button", { name: "Cancel" });
  expect(cancel).toHaveClass("MuiButton-colorSecondary");
  await user.click(cancel);
  expect(submitRequest).not.toHaveBeenCalled();
  await user.click(
    await screen.findByRole("button", {
      name: "Move Dust to a report package",
    }),
  );
  await user.selectOptions(screen.getByRole("combobox"), "80");
  await user.click(screen.getByRole("button", { name: "Move Submission" }));
  expect(submitRequest).toHaveBeenCalledWith({
    url: "/packages/account-projects/123/other-reports/901/move",
    method: "post",
    data: { package_id: 80 },
  });
});
