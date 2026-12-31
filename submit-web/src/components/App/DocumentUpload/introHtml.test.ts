/**
 * @vitest-environment jsdom
 *
 * DOMPurify needs a spec-compliant DOM; happy-dom leaves disallowed children such as <script>
 * in place (capricorn86/happy-dom#1810). See sanitizeBannerHtml.test.ts.
 */
import { describe, expect, it } from "vitest";
import {
  hasHtml,
  introToEditorHtml,
  isBlankRichText,
  renderIntroHtml,
} from "./introHtml";

describe("hasHtml", () => {
  it("detects markup", () => {
    expect(hasHtml("<p>Hello</p>")).toBe(true);
    expect(hasHtml('Text with <a href="x">link</a>')).toBe(true);
  });

  it.each([undefined, null, "", "plain text", "1 < 2 and 3 > 2"])(
    "does not treat %j as markup",
    (value) => {
      expect(hasHtml(value)).toBe(false);
    },
  );
});

describe("isBlankRichText", () => {
  it.each([undefined, null, "", "   ", "<p></p>", "<p><br></p>", "<p> </p><p></p>"])(
    "treats %j as blank",
    (value) => {
      expect(isBlankRichText(value)).toBe(true);
    },
  );

  it.each(["text", "<p>text</p>", "<p><b>text</b></p>"])("treats %j as content", (value) => {
    expect(isBlankRichText(value)).toBe(false);
  });

  it("is not fooled by markup that would reassemble into a tag", () => {
    expect(isBlankRichText("<scr<p></p>ipt>")).toBe(false);
  });
});

describe("introToEditorHtml", () => {
  it("returns nothing for a blank introduction", () => {
    expect(introToEditorHtml("<p><br></p>")).toBe("");
    expect(introToEditorHtml(undefined)).toBe("");
  });

  it("keeps rich text as is", () => {
    expect(introToEditorHtml("<p>Hi</p>")).toBe("<p>Hi</p>");
  });

  // Older plain-text intros could not contain < or >; the API rejected them.
  it("turns plain text lines into escaped paragraphs", () => {
    expect(introToEditorHtml("First line\nSecond & last")).toBe(
      "<p>First line</p><p>Second &amp; last</p>",
    );
  });
});

describe("renderIntroHtml", () => {
  const render = (html: string) => {
    const root = document.createElement("div");
    root.innerHTML = renderIntroHtml(html);
    return root;
  };

  it("keeps links and formatting", () => {
    const root = render('<p><strong>Note</strong> <a href="https://example.com/a.pdf">guide</a></p>');

    expect(root.querySelector("strong")?.textContent).toBe("Note");
    expect(root.querySelector("a")?.getAttribute("href")).toBe("https://example.com/a.pdf");
  });

  it("opens every link in a new tab without leaking the opener", () => {
    const anchor = render('<p><a href="https://example.com">x</a></p>').querySelector("a");

    expect(anchor?.getAttribute("target")).toBe("_blank");
    expect(anchor?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("strips scripts, event handlers and javascript links", () => {
    const root = render(
      '<p onclick="steal()">Hi<script>alert(1)</script><a href="javascript:alert(1)">bad</a><img src=x onerror=alert(1)></p>',
    );

    expect(root.querySelector("script")).toBeNull();
    expect(root.querySelector("img")).toBeNull();
    expect(root.querySelector("p")?.getAttribute("onclick")).toBeNull();
    expect(root.querySelector("a")?.getAttribute("href")).toBeNull();
  });

  it("drops inline styles", () => {
    const root = render('<p style="position:fixed">Styled</p>');

    expect(root.querySelector("p")?.getAttribute("style")).toBeNull();
  });
});
