import { describe, it, expect } from "vitest";
import { AxiosError } from "axios";
import { getApiErrorMessage } from "./apiError";

const axiosError = (data: unknown) =>
  new AxiosError("failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 409,
    statusText: "Conflict",
    headers: {},
    config: {} as never,
    data,
  });

describe("getApiErrorMessage", () => {
  it("returns a plain text response body", () => {
    expect(getApiErrorMessage(axiosError("  Documents already exist.  "), "fallback")).toBe(
      "Documents already exist.",
    );
  });

  it("returns the message of a JSON body", () => {
    expect(getApiErrorMessage(axiosError({ message: "Access Denied" }), "fallback")).toBe(
      "Access Denied",
    );
  });

  it("falls back when the body has no usable message", () => {
    expect(getApiErrorMessage(axiosError({}), "fallback")).toBe("fallback");
    expect(getApiErrorMessage(axiosError("   "), "fallback")).toBe("fallback");
    expect(getApiErrorMessage(axiosError(undefined), "fallback")).toBe("fallback");
  });

  it("falls back for errors that are not axios errors", () => {
    expect(getApiErrorMessage(new Error("boom"), "fallback")).toBe("fallback");
    expect(getApiErrorMessage(undefined, "fallback")).toBe("fallback");
  });
});
