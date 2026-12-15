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
