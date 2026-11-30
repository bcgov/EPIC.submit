import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { canFilterNotStarted } from "@/components/Shared/PermissionGate/utils";
import { USER_MANAGEMENT_ROLE } from "@/models/Role";
import { USER_TYPE } from "@/models/User";
import ProjectFilters from "./ProjectFilters";

it.each([
  [USER_MANAGEMENT_ROLE.SPECIFIC_SUBMISSION_CONTRIBUTOR, false],
  [USER_MANAGEMENT_ROLE.SUBMISSION_ADMIN, true],
] as const)("shows eligible project filters for %s", async (role, expected) => {
  const projects = [
    { id: 1, project: { has_approved_condition: true } },
    { id: 2, project: { has_approved_condition: false } },
  ];
  const roles = [
    { account_project_id: 1, role_name: role },
    { account_project_id: 2, role_name: USER_MANAGEMENT_ROLE.PROJECT_ADMIN },
  ];
  render(<ProjectFilters userType={USER_TYPE.PROPONENT} hideStatusFilter={false}
    showNotStarted={canFilterNotStarted(projects, roles)} />);
  await userEvent.click(screen.getByRole("combobox"));
  const menu = within(await screen.findByRole("listbox"));
  expect(menu.queryByText("Not Started") !== null).toBe(expected);
  expect(menu.getAllByRole("option").length).toBeGreaterThan(1);
});
