import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import {
  getAdminItemTypesQueryOptions,
  getAdminPackageTypeQueryOptions,
  getAdminPackageTypesQueryOptions,
  getPackageTypeLookupsQueryOptions,
  useCreateItemType,
  useCreatePackageType,
  useExportPackageType,
  useGetAdminItemTypes,
  useGetAdminPackageType,
  useGetAdminPackageTypes,
  useGetPackageTypeLookups,
  useImportPackageType,
  useUpdateItemType,
  useUpdatePackageType,
} from "./usePackageTypeAdmin";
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

const expectInvalidated = (spy: ReturnType<typeof vi.spyOn>) => {
  for (const key of [
    QUERY_KEY.ADMIN_PACKAGE_TYPES,
    QUERY_KEY.ADMIN_ITEM_TYPES,
    QUERY_KEY.PACKAGE_TYPE_LOOKUPS,
    QUERY_KEY.PACKAGE_TYPES,
  ]) {
    expect(spy).toHaveBeenCalledWith({ queryKey: [key] });
  }
};

describe("package type admin queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists item types", async () => {
    mockSubmitRequest.mockResolvedValue([{ id: 4 }]);
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useGetAdminItemTypes(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({ method: "GET", url: "staff/item-types" });
    expect(getAdminItemTypesQueryOptions().queryKey).toEqual([QUERY_KEY.ADMIN_ITEM_TYPES]);
  });

  it("lists package types", async () => {
    mockSubmitRequest.mockResolvedValue([{ id: 1 }]);
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useGetAdminPackageTypes(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ id: 1 }]);
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      method: "GET",
      url: "staff/package-types",
    });
    expect(getAdminPackageTypesQueryOptions().queryKey).toEqual([
      QUERY_KEY.ADMIN_PACKAGE_TYPES,
    ]);
  });

  it("fetches one package type", async () => {
    mockSubmitRequest.mockResolvedValue({ id: 7 });
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useGetAdminPackageType(7), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      method: "GET",
      url: "staff/package-types/7",
    });
    expect(getAdminPackageTypeQueryOptions(7).queryKey).toEqual([
      QUERY_KEY.ADMIN_PACKAGE_TYPES,
      7,
    ]);
  });

  it("does not fetch without an id", () => {
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useGetAdminPackageType(undefined), {
      wrapper,
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(mockSubmitRequest).not.toHaveBeenCalled();
  });

  it("fetches the lookups", async () => {
    mockSubmitRequest.mockResolvedValue({ ea_acts: [] });
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useGetPackageTypeLookups(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      method: "GET",
      url: "staff/package-types/lookups",
    });
    expect(getPackageTypeLookupsQueryOptions().queryKey).toEqual([
      QUERY_KEY.PACKAGE_TYPE_LOOKUPS,
    ]);
  });
});

describe("package type admin mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a package type and refreshes every package type list", async () => {
    const created = { id: 9, name: "DPD", created: true };
    mockSubmitRequest.mockResolvedValue(created);
    const onSuccess = vi.fn();
    const { wrapper, queryClient } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const data = { package_type_name: "DPD" } as never;

    const { result } = renderHook(() => useCreatePackageType({ onSuccess }), {
      wrapper,
    });
    await act(async () => {
      result.current.mutate({ data });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      url: "staff/package-types",
      method: "post",
      data,
    });
    expect(onSuccess).toHaveBeenCalledWith(created);
    expectInvalidated(invalidateSpy);
  });

  it("updates a package type", async () => {
    mockSubmitRequest.mockResolvedValue({ id: 4 });
    const { wrapper, queryClient } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useUpdatePackageType(), { wrapper });
    await act(async () => {
      result.current.mutate({ packageTypeId: 4, data: { mandatory: true } });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      url: "staff/package-types/4",
      method: "put",
      data: { mandatory: true },
    });
    expectInvalidated(invalidateSpy);
  });

  it("creates an item type", async () => {
    mockSubmitRequest.mockResolvedValue({ id: 2 });
    const { wrapper, queryClient } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const data = { name: "Table", submission_method: "DOCUMENT_UPLOAD" } as const;

    const { result } = renderHook(() => useCreateItemType(), { wrapper });
    await act(async () => {
      result.current.mutate({ data });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      url: "staff/item-types",
      method: "post",
      data,
    });
    expectInvalidated(invalidateSpy);
  });

  it("updates the upload configuration of an item type", async () => {
    mockSubmitRequest.mockResolvedValue({ id: 2 });
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useUpdateItemType(), { wrapper });
    await act(async () => {
      result.current.mutate({ itemTypeId: 2, data: { upload_config: null } });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      url: "staff/item-types/2",
      method: "put",
      data: { upload_config: null },
    });
  });

  it("fetches the export of a package type", async () => {
    mockSubmitRequest.mockResolvedValue({ format: "epic-submit.package-type" });
    const onSuccess = vi.fn();
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useExportPackageType({ onSuccess }), { wrapper });
    await act(async () => {
      result.current.mutate({ packageTypeId: 5 });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({ method: "GET", url: "staff/package-types/5/export" });
    expect(onSuccess.mock.calls[0][0]).toEqual({ format: "epic-submit.package-type" });
  });

  it("checks an import with a dry run without refreshing anything", async () => {
    mockSubmitRequest.mockResolvedValue({ dry_run: true });
    const { wrapper, queryClient } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useImportPackageType(), { wrapper });
    await act(async () => {
      result.current.mutate({ data: { format: "x" }, dryRun: true });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      url: "staff/package-types/import?dry_run=true",
      method: "post",
      data: { format: "x" },
    });
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("imports a package type and refreshes the lists", async () => {
    mockSubmitRequest.mockResolvedValue({ dry_run: false });
    const { wrapper, queryClient } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useImportPackageType(), { wrapper });
    await act(async () => {
      result.current.mutate({ data: { format: "x" }, dryRun: false });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      url: "staff/package-types/import",
      method: "post",
      data: { format: "x" },
    });
    expectInvalidated(invalidateSpy);
  });

  it("reports mutation errors to the caller", async () => {
    mockSubmitRequest.mockRejectedValue(new Error("conflict"));
    const onError = vi.fn();
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useUpdatePackageType({ onError }), {
      wrapper,
    });
    await act(async () => {
      result.current.mutate({ packageTypeId: 4, data: {} });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(onError).toHaveBeenCalled();
  });
});
