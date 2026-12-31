import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppConfig } from "@/utils/config";
import { ResponsibilityStatement } from "./ResponsibilityStatement";

vi.mock("@/utils/config", () => ({
  AppConfig: { supportMpEmail: "EAO.ManagementPlanSupport@gov.bc.ca" },
}));

describe("ResponsibilityStatement", () => {
  it("states the holder's responsibility for the given items with a mailto link", () => {
    render(<ResponsibilityStatement items="management plan" />);
    expect(screen.getByTestId("responsibility-statement")).toHaveTextContent(
      `You are responsible for making sure every management plan your certificate requires is listed here. If one is missing, contact the EAO at ${AppConfig.supportMpEmail}.`,
    );
    expect(
      screen.getByRole("link", { name: AppConfig.supportMpEmail }),
    ).toHaveAttribute("href", `mailto:${AppConfig.supportMpEmail}`);
  });
});
