import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { useGetDocumentWorkPhasesByProjectId } from "./useDocumentWorkPhases";
import { DocumentWorkPhase } from "@/models/DocumentWorkPhase";

vi.mock("@/utils/axiosUtils", () => ({
  submitRequest: vi.fn(),
}));

import { submitRequest } from "@/utils/axiosUtils";

const mockSubmitRequest = vi.mocked(submitRequest);

const wrapper = ({ children }: { children: React.ReactNode }) =>
  createElement(
    QueryClientProvider,
    { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
    children,
  );

describe("useGetDocumentWorkPhasesByProjectId", () => {
  beforeEach(() => {
    mockSubmitRequest.mockReset();
  });

  it("requests the work phases of the project", async () => {
    const data: DocumentWorkPhase[] = [
      { work_id: 7, work_title: "EA Work", phase: "Early" },
    ];
    mockSubmitRequest.mockResolvedValue(data);

    const { result } = renderHook(
      () => useGetDocumentWorkPhasesByProjectId({ projectId: 12 }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.data).toEqual(data));
    expect(mockSubmitRequest).toHaveBeenCalledWith({
      method: "GET",
      url: "projects/12/document-work-phases",
    });
  });

  it("does not request anything without a project", () => {
    renderHook(() => useGetDocumentWorkPhasesByProjectId({}), { wrapper });

    expect(mockSubmitRequest).not.toHaveBeenCalled();
  });

  it("does not request anything when disabled", () => {
    renderHook(
      () =>
        useGetDocumentWorkPhasesByProjectId({ projectId: 12, enabled: false }),
      { wrapper },
    );

    expect(mockSubmitRequest).not.toHaveBeenCalled();
  });
});
