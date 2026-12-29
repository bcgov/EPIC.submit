import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Uploader from "./Uploader";

const makeFile = (name: string) =>
  new File(["content"], name, { type: "application/zip" });

const drop = (files: File[]) => {
  const zone = document.querySelector('[data-cy="uploader"]')!.firstElementChild as HTMLElement;
  fireEvent.drop(zone, {
    dataTransfer: {
      files,
      items: files.map((file) => ({
        kind: "file",
        type: file.type,
        getAsFile: () => file,
      })),
      types: ["Files"],
    },
  });
};

describe("Uploader", () => {
  it("accepts a single dropped file when multiple is false", async () => {
    const onDrop = vi.fn();
    render(
      <Uploader multiple={false} onDrop={onDrop}>
        <span>drop</span>
      </Uploader>,
    );
    drop([makeFile("a.zip")]);
    await waitFor(() => expect(onDrop).toHaveBeenCalledTimes(1));
  });

  it("rejects several dropped files when multiple is false", async () => {
    const onDrop = vi.fn();
    render(
      <Uploader multiple={false} onDrop={onDrop}>
        <span>drop</span>
      </Uploader>,
    );
    drop([makeFile("a.zip"), makeFile("b.zip")]);
    expect(
      await screen.findByText("Only one file can be uploaded at a time."),
    ).toBeInTheDocument();
    expect(onDrop).not.toHaveBeenCalled();
  });

  it("accepts several dropped files by default", async () => {
    const onDrop = vi.fn();
    render(
      <Uploader onDrop={onDrop}>
        <span>drop</span>
      </Uploader>,
    );
    drop([makeFile("a.zip"), makeFile("b.zip")]);
    await waitFor(() => expect(onDrop).toHaveBeenCalledTimes(1));
    expect(onDrop.mock.calls[0][0]).toHaveLength(2);
  });
});