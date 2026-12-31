import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import UserStatusChip, { INACTIVE_USER_TOOLTIP } from "./index";

describe("UserStatusChip", () => {
  it("renders the label provided by the API", () => {
    render(<UserStatusChip status="INACTIVE" label="Inactive User" />);

    expect(screen.getByText("Inactive User")).toBeInTheDocument();
  });

  it("falls back to the built-in label when none is provided", () => {
    render(<UserStatusChip status="PENDING" />);

    expect(screen.getByText("Invited")).toBeInTheDocument();
  });

  it("falls back to the built-in label when the label is null", () => {
    render(<UserStatusChip status="ACTIVE" label={null} />);

    expect(screen.getByText("Active User")).toBeInTheDocument();
  });

  it("shows the inactivity tooltip when hovering the inactive badge", async () => {
    render(<UserStatusChip status="INACTIVE" label="Inactive User" />);

    await userEvent.hover(screen.getByText("Inactive User"));

    expect(await screen.findByRole("tooltip")).toHaveTextContent(INACTIVE_USER_TOOLTIP);
  });

  it("does not show a tooltip for other statuses", async () => {
    render(<UserStatusChip status="ACTIVE" label="Active User" />);

    await userEvent.hover(screen.getByText("Active User"));

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
