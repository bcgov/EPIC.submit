import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import {
  getAdminPhasesQueryOptions,
  useGetAdminPhases,
  useUpdatePhaseSubmit,
} from "./usePhaseAdmin";
import { QUERY_KEY } from "./constants";

vi.mock("@/utils/axiosUtils", () => ({
  submitRequest: vi.fn(),
}));

import { submitRequest } from "@/utils/axiosUtils";

const mockSubmitRequest = vi.mocked(submitRequest);

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return {
    queryClient,
    wrapper: ({ children }: { children: React.ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  };
}

describe("usePhaseAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists the phases", async () => {
    mockSubmitRequest.mockResolvedValue([{ id: 1 }]);
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useGetAdminPhases(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ id: 1 }]);
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      method: "GET",
      url: "staff/track-phases",
    });
    expect(getAdminPhasesQueryOptions().queryKey).toEqual([QUERY_KEY.ADMIN_PHASES]);
  });

  it("turns submissions on and refreshes everything that depends on the flag", async () => {
    mockSubmitRequest.mockResolvedValue({ id: 4, enable_submit: true });
    const onSuccess = vi.fn();
    const { wrapper, queryClient } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useUpdatePhaseSubmit({ onSuccess }), {
      wrapper,
    });
    await act(async () => {
      result.current.mutate({ phaseId: 4, enableSubmit: true });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      url: "staff/track-phases/4",
      method: "put",
      data: { enable_submit: true },
    });
    expect(onSuccess).toHaveBeenCalledWith({ id: 4, enable_submit: true });
    for (const key of [
      QUERY_KEY.ADMIN_PHASES,
      QUERY_KEY.PACKAGE_TYPE_LOOKUPS,
      QUERY_KEY.ADMIN_PACKAGE_TYPES,
      QUERY_KEY.PACKAGE_TYPES,
    ]) {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [key] });
    }
  });

  it("turns submissions off", async () => {
    mockSubmitRequest.mockResolvedValue({ id: 4, enable_submit: false });
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useUpdatePhaseSubmit(), { wrapper });
    await act(async () => {
      result.current.mutate({ phaseId: 4, enableSubmit: false });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      url: "staff/track-phases/4",
      method: "put",
      data: { enable_submit: false },
    });
  });

  it("reports failures without refreshing", async () => {
    mockSubmitRequest.mockRejectedValue(new Error("boom"));
    const onError = vi.fn();
    const { wrapper, queryClient } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useUpdatePhaseSubmit({ onError }), {
      wrapper,
    });
    await act(async () => {
      result.current.mutate({ phaseId: 4, enableSubmit: true });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(onError).toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });
});
