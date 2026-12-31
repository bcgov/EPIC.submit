import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

// Capture the component passed to createFileRoute so we can render it directly.
const routeHolder = vi.hoisted(() => ({
  component: undefined as (() => JSX.Element) | undefined,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: () => JSX.Element }) => {
    routeHolder.component = options.component;
    return {};
  },
}));

// Mock the form store so each test controls entityName + invitation.
const mockUseCreateAccountFormStore = vi.fn();
vi.mock("@/components/App/AccountRegistration/formStore", () => ({
  useCreateAccountFormStore: () => mockUseCreateAccountFormStore(),
}));

// Mock the invitation proponent hook so no network/eligibility data is needed.
const mockUseGetInvitationProponent = vi.fn();
vi.mock("@/hooks/api/useInvitations", () => ({
  useGetInvitationProponent: (...args: unknown[]) =>
    mockUseGetInvitationProponent(...args),
}));

vi.mock(
  "@/components/App/AccountRegistration/ProjectConfirmationForm",
  () => ({
    default: () => <div data-testid="project-confirmation-form" />,
  }),
);

// Import after mocks are registered so createFileRoute captures the component.
import "./confirm-projects";

const ENTITY_NAME = "Acme Corp";

const ConfirmProjects = () => {
  if (!routeHolder.component) {
    throw new Error("Route component was not captured");
  }
  const Component = routeHolder.component;
  return <Component />;
};

describe("ConfirmProjects copy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseCreateAccountFormStore.mockReturnValue({
      entityName: ENTITY_NAME,
      invitation: { proponent_id: 1, token: "test-token", eligible_entries: [] },
    });
    mockUseGetInvitationProponent.mockReturnValue({ data: undefined });
  });

  it("shows the invited EA and Post Decision cards with their submission types", () => {
    mockUseCreateAccountFormStore.mockReturnValue({
      entityName: ENTITY_NAME,
      invitation: { eligible_entries: [{ project_id: 1, work_ids: [2], non_work_item_types: ["MP"] }] },
    });
    mockUseGetInvitationProponent.mockReturnValue({
      data: { eligibility_entries: [
        { project_id: 1, work_id: 2, project_name: "Copper Mine", current_phase: "Early Engagement" },
        { project_id: 1, non_work_item_type: "MP", project_name: "Copper Mine", current_phase: "Post Decision" },
      ] },
    });

    render(<ConfirmProjects />);
    expect(screen.getByRole("heading", { name: "Environmental Assessment" })).toBeVisible();
    expect(screen.getByText(/Initial Project Description and Engagement Plan/)).toBeVisible();
    expect(screen.getByRole("heading", { name: /Management Plans & Related Documents.*Reports & Recurring Submissions/ })).toBeVisible();
    expect(screen.getByText(/Project Notifications and Compliance Self-Reports/)).toBeVisible();
    expect(screen.getByText("Post-Decision")).toBeVisible();
  });

  it("renders the Project Account(s) heading", () => {
    render(<ConfirmProjects />);
    expect(screen.getByText("Project Account(s)")).toBeInTheDocument();
  });

  it("scopes the body to the account being set up and references entityName", () => {
    render(<ConfirmProjects />);
    expect(
      screen.getByText(
        `We found the following Project(s)/Work(s) associated with ${ENTITY_NAME}.`,
      ),
    ).toBeInTheDocument();
  });
});
