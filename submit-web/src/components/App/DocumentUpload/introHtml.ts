import { sanitizeBannerHtml } from "@/utils/sanitizeBannerHtml";

/** Upper bound of the saved introduction, markup included. Matches the API limit. */
export const INTRO_MAX_LENGTH = 5000;

const HTML_TAG = /<\/?[a-z][^>]*>/i;

/** Whether the saved introduction holds markup, as opposed to plain text from an older config. */
export const hasHtml = (value?: string | null): boolean =>
  HTML_TAG.test(value ?? "");

/**
 * Whether the introduction shows nothing. Parses the HTML instead of stripping tags with a regex,
 * so crafted markup cannot be reassembled into visible text.
 */
export const isBlankRichText = (value?: string | null): boolean => {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return true;
  const doc = new DOMParser().parseFromString(trimmed, "text/html");
  return (doc.body.textContent ?? "").trim().length === 0;
};

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML to load into the rich text editor; plain text from an older config becomes paragraphs. */
export const introToEditorHtml = (intro?: string | null): string => {
  if (isBlankRichText(intro)) return "";
  if (hasHtml(intro)) return intro as string;
  return (intro as string)
    .split(/\r?\n/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
};

/**
 * Sanitized HTML of an introduction, with every link opening in a new tab (as the checklist guide
 * link did). The sanitizer runs first, so the attributes added here cannot carry anything unsafe.
 */
export const renderIntroHtml = (intro: string): string => {
  const doc = new DOMParser().parseFromString(
    sanitizeBannerHtml(intro),
    "text/html",
  );
  doc.querySelectorAll("a").forEach((anchor) => {
    anchor.setAttribute("target", "_blank");
    anchor.setAttribute("rel", "noopener noreferrer");
  });
  return doc.body.innerHTML;
};
