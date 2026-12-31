import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { DocumentLink } from "./DocumentLink";

it("offers keyboard and pointer downloads only when available", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  const props = { name: "Annual Report.pdf", loading: false, onClick };
  const { rerender } = render(<DocumentLink {...props} />);
  const button = screen.getByRole("button", { name: props.name });
  await user.tab();
  expect(button).toHaveFocus();
  await user.keyboard("{Enter}");
  await user.click(button);
  expect(onClick).toHaveBeenCalledTimes(2);
  rerender(<DocumentLink {...props} disabled />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText(props.name)).toBeVisible();
  rerender(<DocumentLink {...props} loading />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByRole("progressbar")).toBeVisible();
});
