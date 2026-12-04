import { isAxiosError } from "axios";

const readMessage = (data: unknown): string | undefined => {
  if (typeof data === "string" && data.trim()) return data.trim();
  if (data && typeof data === "object") {
    const { message } = data as { message?: unknown };
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  return undefined;
};

/**
 * Return the message the API sent with an error response, or the fallback.
 * The API answers either with a plain text body or with a JSON `message`.
 */
export const getApiErrorMessage = (error: unknown, fallback: string): string => {
  if (isAxiosError(error)) {
    return readMessage(error.response?.data) ?? fallback;
  }
  return fallback;
};
