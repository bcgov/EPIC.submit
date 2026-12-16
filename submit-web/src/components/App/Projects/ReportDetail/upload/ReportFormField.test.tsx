import { render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { FormProvider, useForm } from "react-hook-form";
import userEvent from "@testing-library/user-event";
import ControlledSelect from "@/components/Shared/ControlledFormFields/ControlledSelect";
import ControlledTextField from "@/components/Shared/ControlledFormFields/ControlledTextField";
import { ReportFormField } from "./ReportFormField";
import { reportSelectSlotProps, reportTextSlotProps } from "./reportFieldSlots";

function Fields() {
  const form = useForm({ defaultValues: { phase: "", name: "" } });
  return (
    <FormProvider {...form}>
      <ReportFormField name="phase" label="Phase" helperText="Choose one">
        {(control) => (
          <ControlledSelect
            id={control.id}
            name="phase"
            options={[]}
            helperText=""
            slotProps={reportSelectSlotProps(control, true)}
          />
        )}
      </ReportFormField>
      <ReportFormField
        name="name"
        label="Name"
        helperText="Certificate name"
        controlShowsError
      >
        {(control) => (
          <ControlledTextField
            id={control.id}
            name="name"
            helperText=""
            slotProps={reportTextSlotProps(control, true)}
          />
        )}
      </ReportFormField>
      <ReportFormField name="frequency" label="Frequency" optional>
        {(control) => <input id={control.id} />}
      </ReportFormField>
      <button
        onClick={() => {
          form.setError("phase", { message: "Select a phase." });
          form.setError("name", { message: "Enter a name." });
        }}
      >
        Validate
      </button>
    </FormProvider>
  );
}
it("associates labels, help and a single error with each control", async () => {
  const user = userEvent.setup();
  render(<Fields />);
  const phase = screen.getByRole("combobox", { name: "Phase" });
  const name = screen.getByRole("textbox", { name: "Name" });
  expect(screen.getByLabelText("Frequency (optional)")).toBeVisible();
  for (const field of [phase, name])
    expect(field).toHaveAttribute("aria-required", "true");
  await user.click(screen.getByText("Validate"));
  expect(phase).toHaveAccessibleDescription("Choose one Select a phase.");
  expect(name).toHaveAccessibleDescription("Certificate name Enter a name.");
  expect(screen.getAllByText("Select a phase.")).toHaveLength(1);
  expect(screen.getAllByText("Enter a name.")).toHaveLength(1);
});
