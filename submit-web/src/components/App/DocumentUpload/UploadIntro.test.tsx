/**
 * @vitest-environment jsdom
 *
 * DOMPurify needs a spec-compliant DOM; happy-dom leaves disallowed children such as <script>
 * in place (capricorn86/happy-dom#1810). See sanitizeBannerHtml.test.ts.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { UploadIntro } from "./UploadIntro";

describe("UploadIntro", () => {
  it.each([undefined, null, "", "   ", "<p></p>", "<p><br></p>"])(
    "renders nothing for %j",
    (intro) => {
      const { container } = render(<UploadIntro intro={intro} />);

      expect(container).toBeEmptyDOMElement();
    },
  );

  it("renders rich text with a link that opens in a new tab", () => {
    render(
      <UploadIntro intro='<p>Find it in the <a href="https://example.com/guide.pdf">Early Engagement Guide (PDF)</a>.</p>' />,
    );

    const link = screen.getByRole("link", { name: "Early Engagement Guide (PDF)" });
    expect(link).toHaveAttribute("href", "https://example.com/guide.pdf");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("removes scripts and event handlers before displaying", () => {
    render(
      <UploadIntro intro='<p onclick="steal()">Safe<script>window.hacked = true</script></p>' />,
    );

    const intro = screen.getByTestId("upload-intro");
    expect(intro.querySelector("script")).toBeNull();
    expect(intro.querySelector("[onclick]")).toBeNull();
    expect(intro).toHaveTextContent("Safe");
  });

  it("shows plain text from an older config with its line breaks", () => {
    render(<UploadIntro intro={"First line\nSecond line"} />);

    const text = screen.getByText(/First line/);
    expect(text.textContent).toBe("First line\nSecond line");
    expect(text).toHaveStyle({ whiteSpace: "pre-line" });
    expect(screen.queryByTestId("upload-intro")).toBeNull();
  });
});
