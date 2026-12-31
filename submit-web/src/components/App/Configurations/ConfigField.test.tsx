import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { ReactNode, useEffect } from "react";
import { ConfigField } from "./ConfigField";

const Form = ({ error, children }: { error?: string; children: ReactNode }) => {
  const methods = useForm({ defaultValues: { title: "" } });
  const { setError } = methods;
  useEffect(() => {
    if (error) setError("title", { message: error });
  }, [error, setError]);
  return <FormProvider {...methods}>{children}</FormProvider>;
};

const field = (
  <ConfigField name="title" label="Title" helperText="Shown to proponents.">
    {({ id, describedBy }) => <input id={id} aria-describedby={describedBy || undefined} />}
  </ConfigField>
);

describe("ConfigField", () => {
  it("labels the input and describes it by the helper text", () => {
    render(<Form>{field}</Form>);

    const input = screen.getByLabelText("Title");
    expect(input).toHaveAccessibleDescription("Shown to proponents.");
  });

  it("shows the error under the input and adds it to the description", async () => {
    render(<Form error="Title is required.">{field}</Form>);

    const error = await screen.findByText("Title is required.");
    const input = screen.getByLabelText("Title");
    expect(input.getAttribute("aria-describedby")?.split(" ")).toEqual([
      screen.getByText("Shown to proponents.").id,
      error.id,
    ]);
  });

  it("marks an optional field after the label", () => {
    render(
      <Form>
        <ConfigField name="title" label="Phase label" optional>
          {({ id }) => <input id={id} />}
        </ConfigField>
      </Form>,
    );

    expect(screen.getByLabelText("Phase label (optional)")).toBeInTheDocument();
  });

  it("leaves the error to a control that prints its own", async () => {
    render(
      <Form error="Too long.">
        <ConfigField name="title" label="Title" controlShowsError>
          {({ id }) => <input id={id} />}
        </ConfigField>
      </Form>,
    );

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText("Too long.")).not.toBeInTheDocument();
  });
});

describe("ConfigField outside a FormProvider", () => {
  it("renders without a form and shows the error it is given", () => {
    render(
      <ConfigField name="name" label="Name" helperText="Shown to proponents." error="Name is required.">
        {({ id, describedBy }) => <input id={id} aria-describedby={describedBy || undefined} />}
      </ConfigField>,
    );

    const input = screen.getByLabelText("Name");
    expect(screen.getByText("Name is required.")).toBeInTheDocument();
    expect(input).toHaveAccessibleDescription("Shown to proponents. Name is required.");
  });

  it("shows nothing under the input without an error", () => {
    render(
      <ConfigField name="name" label="Name">
        {({ id }) => <input id={id} />}
      </ConfigField>,
    );

    expect(screen.getByLabelText("Name")).not.toHaveAttribute("aria-describedby");
  });
});

describe("ConfigField error prop with a form", () => {
  it("wins over the form context error", async () => {
    render(
      <Form error="From the form.">
        <ConfigField name="title" label="Title" error="From the prop.">
          {({ id }) => <input id={id} />}
        </ConfigField>
      </Form>,
    );

    expect(await screen.findByText("From the prop.")).toBeInTheDocument();
    expect(screen.queryByText("From the form.")).not.toBeInTheDocument();
  });
});

describe("ConfigField width", () => {
  it("limits fields to 600px unless fullWidth", () => {
    render(
      <>
        <ConfigField name="short" label="Short">
          {({ id }) => <input id={id} />}
        </ConfigField>
        <ConfigField name="long" label="Long" fullWidth>
          {({ id }) => <textarea id={id} />}
        </ConfigField>
      </>,
    );

    expect(screen.getByTestId("config-field-short")).toHaveStyle({ maxWidth: "600px" });
    expect(screen.getByTestId("config-field-long")).toHaveStyle({ maxWidth: "none" });
  });
});