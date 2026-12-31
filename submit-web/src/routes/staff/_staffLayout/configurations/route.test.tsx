import { describe, it, expect, vi } from "vitest";

// Capture the options given to createFileRoute so the guard can be called directly.
const routeHolder = vi.hoisted(() => ({
  options: undefined as
    | {
        beforeLoad: (args: { context: { account: unknown } }) => unknown;
      }
    | undefined,
}));

const redirect = vi.hoisted(() => vi.fn((target: unknown) => ({ redirected: target })));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: typeof routeHolder.options) => {
    routeHolder.options = options;
    return {};
  },
  redirect,
  Outlet: () => null,
}));

vi.mock("@/components/App/Configurations/ConfigurationTabs", () => ({
  ConfigurationTabs: () => null,
}));

import "./route";

const runGuard = (account: unknown) =>
  routeHolder.options?.beforeLoad({ context: { account } });

describe("configurations layout guard", () => {
  it("lets users with full_access through", () => {
    expect(runGuard({ isLoading: false, roles: ["eao_view", "full_access"] })).toBeUndefined();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["only eao_create", ["eao_view", "eao_create"]],
    ["no roles", []],
    ["missing roles", undefined],
  ])("redirects users with %s to unauthorized", (_label, roles) => {
    const result = runGuard({ isLoading: false, roles });

    expect(redirect).toHaveBeenLastCalledWith({ to: "/unauthorized" });
    expect(result).toEqual({ redirected: { to: "/unauthorized" } });
  });

  it("waits while the account is still loading", () => {
    redirect.mockClear();

    expect(runGuard({ isLoading: true, roles: [] })).toBeUndefined();
    expect(redirect).not.toHaveBeenCalled();
  });
});
