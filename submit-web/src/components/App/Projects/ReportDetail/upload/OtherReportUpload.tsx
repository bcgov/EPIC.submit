import { useState, useRef } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { DateReceivedField } from "./DateReceivedField";
import {
  DateReceivedForm,
  formatDateReceived,
  getDateReceivedError,
} from "./dateReceived";
import { Alert, Box, Button } from "@mui/material";
import ControlledSelect from "@/components/Shared/ControlledFormFields/ControlledSelect";
import ControlledTextField from "@/components/Shared/ControlledFormFields/ControlledTextField";
import { ReportFormField } from "./ReportFormField";
import { reportSelectSlotProps, reportTextSlotProps } from "./reportFieldSlots";
import { useBlocker } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { AccountProject } from "@/models/Project";
import { submitRequest } from "@/utils/axiosUtils";
import { useReportPhases } from "@/hooks/api/useReportPhases";
import { useApprovedReportConditions } from "@/hooks/useConditions";
import { saveObject } from "@/hooks/api/useObjectStorage";
import { QUERY_KEY } from "@/hooks/api/constants";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import {
  ReportDocumentUploadForm,
  ReportUploadSubmission,
} from "./ReportDocumentUploadForm";
import { StagedFile } from "./ReportUploadSection";
import { getReportUploadLayout } from "../reportUploadLayout";
import {
  SUBMIT_FAILURE_MESSAGE,
  SUBMIT_SUCCESS_MESSAGE,
} from "../reportUpload";

const frequencies = [
  "As Needed",
  "One Time",
  "Annually",
  "Semi-Annually",
  "Quarterly",
  "Monthly",
  "Weekly",
];
const layout = getReportUploadLayout(null);
layout.primary.heading = "Upload Report or Recurring Submission";
layout.primary.description = "Your report or notification.";

type Props = {
  staff?: boolean;
  accountProject: AccountProject;
  uploadedByName: string;
  onClose: (replace: boolean) => void;
};

export function OtherReportUpload({
  staff = false,
  accountProject,
  uploadedByName,
  onClose,
}: Props) {
  const form = useForm<
    DateReceivedForm & {
      condition: string;
      number: string;
      name: string;
      phase: string;
      frequency: string;
    }
  >({
    defaultValues: {
      receivedDate: null,
      condition: "",
      number: "",
      name: "",
      phase: "",
      frequency: "",
    },
  });
  const client = useQueryClient();
  const [requestId] = useState(() => crypto.randomUUID());
  const uploaded = useRef(new Map<string, string>());
  const submitting = useRef(false);
  useBlocker({
    enableBeforeUnload: () => submitting.current,
    shouldBlockFn: () => {
      if (!submitting.current) return false;
      notify.info("Please wait for your upload to finish.");
      return true;
    },
  });
  const conditions = useApprovedReportConditions(
    accountProject.project.epic_guid,
  );
  const phases = useReportPhases();
  const choices = new Map<string, string>();
  for (const row of conditions.data ?? []) {
    if (
      row.condition_attributes?.requires_management_plan === "true" &&
      row.condition_number != null
    ) {
      choices.set(
        `Condition ${row.condition_number}: ${row.plan_name || row.condition_name || ""}`,
        String(row.condition_number),
      );
    }
  }
  const { condition, number, name, phase, frequency } = form.watch();
  const errors = {
    condition:
      condition !== "Other" && !choices.has(condition) && "Select a condition.",
    number:
      condition === "Other" && !number.trim() && "Enter the condition number.",
    name: !name.trim() && "Enter a report name.",
    phase: !phase && "Select a phase.",
  };
  function validate() {
    const fields = ["condition", "number", "name", "phase"] as const;
    const first = fields.find((key) => errors[key]);
    for (const key of fields) {
      const message = errors[key];
      if (message)
        form.setError(key, { message }, { shouldFocus: key === first });
      else form.clearErrors(key);
    }
    if (staff) {
      const message = getDateReceivedError(form.getValues("receivedDate"));
      if (message) {
        form.setError("receivedDate", { message }, { shouldFocus: !first });
        return false;
      }
    }
    return !first;
  }
  const options = (labels: string[]) =>
    labels.map((label) => ({ label, value: label }));
  async function upload(files: StagedFile[], folder: string) {
    const documents = [];
    for (const { id, file } of files) {
      const prefix = `submissions/other-reports/${accountProject.id}/${folder}`;
      const url =
        uploaded.current.get(id) ??
        (await saveObject({
          file,
          fileDetails: { filename: file.name, folder: prefix },
        }));
      uploaded.current.set(id, url);
      documents.push({ name: file.name, url });
    }
    return documents;
  }
  async function submit({
    primaryFiles,
    supportingFiles,
  }: ReportUploadSubmission) {
    submitting.current = true;
    try {
      const primary = await upload(
        primaryFiles,
        layout.primary.destination.value,
      );
      const supporting = await upload(
        supportingFiles,
        layout.supporting.destination.value,
      );
      await submitRequest({
        url: `/packages/account-projects/${accountProject.id}/other-reports`,
        method: "post",
        data: {
          request_id: requestId,
          ...(staff && {
            received_date: formatDateReceived(form.getValues("receivedDate")!),
          }),
          report_name: name.trim(),
          condition_reference:
            condition === "Other" ? number.trim() : choices.get(condition),
          phase,
          frequency: frequency || null,
          primary,
          supporting,
        },
      });
      for (const key of [
        "other-reports",
        QUERY_KEY.SUBMISSION_PACKAGE,
        QUERY_KEY.ACCOUNT_PROJECT,
        QUERY_KEY.ACCOUNT_PROJECTS,
        QUERY_KEY.USER_PROJECTS,
      ]) {
        void client.invalidateQueries({ queryKey: [key] });
      }
      notify.success(SUBMIT_SUCCESS_MESSAGE);
    } catch (error) {
      notify.error(
        (isAxiosError(error) && error.response?.data?.message) ||
          SUBMIT_FAILURE_MESSAGE,
      );
      return;
    } finally {
      submitting.current = false;
    }
    onClose(true);
  }
  const information = (
    <Box
      sx={{
        display: "grid",
        gap: 2,
        width: "100%",
      }}
    >
      <BarBlueTitle title="Document Information" bold={false} />
      {conditions.isError && (
        <Alert severity="warning">
          The condition list is unavailable. Select Other to enter the condition
          number.
        </Alert>
      )}
      <Box sx={{ display: "grid", gap: "36px" }}>
        <ReportFormField
          name="condition"
          label="Condition"
          helperText="Select the condition this document is submitted for. Only conditions that require a management plan are listed. If the condition is not listed, select Other."
        >
          {(control) => (
            <ControlledSelect
              fullWidth
              name="condition"
              clearable={false}
              options={options([...choices.keys(), "Other"])}
              onChange={() => form.clearErrors("condition")}
              id={control.id}
              helperText=""
              slotProps={reportSelectSlotProps(control, true)}
            />
          )}
        </ReportFormField>
        {condition === "Other" && (
          <ReportFormField
            name="number"
            label="Condition number"
            helperText="As written in your certificate, for example 11.2 or 14.3(b)."
            controlShowsError
          >
            {(control) => (
              <ControlledTextField
                fullWidth
                name="number"
                onChange={(e) => {
                  if (e.target.value.trim()) form.clearErrors("number");
                }}
                id={control.id}
                helperText=""
                slotProps={reportTextSlotProps(control, true)}
              />
            )}
          </ReportFormField>
        )}
        <ReportFormField
          name="name"
          label="Report Name"
          helperText="For example, Caribou Monitoring Report 2026."
          controlShowsError
        >
          {(control) => (
            <ControlledTextField
              fullWidth
              name="name"
              onChange={(e) => {
                if (e.target.value.trim()) form.clearErrors("name");
              }}
              id={control.id}
              helperText=""
              slotProps={reportTextSlotProps(control, true)}
            />
          )}
        </ReportFormField>
        {phases.isError && (
          <Alert
            severity="error"
            action={
              <Button variant="text" onClick={() => phases.refetch()}>
                Retry
              </Button>
            }
          >
            Could not load report phases.
          </Alert>
        )}
        <ReportFormField name="phase" label="Phase">
          {(control) => (
            <ControlledSelect
              fullWidth
              name="phase"
              placeholder="Select a phase"
              clearable={false}
              options={options(phases.data?.phases ?? [])}
              onChange={() => form.clearErrors("phase")}
              id={control.id}
              helperText=""
              slotProps={reportSelectSlotProps(control, true)}
            />
          )}
        </ReportFormField>
        <ReportFormField name="frequency" label="Frequency" optional>
          {(control) => (
            <ControlledSelect
              fullWidth
              name="frequency"
              clearable={false}
              placeholder="No frequency"
              options={[
                { value: "", label: "No frequency" },
                ...options(frequencies),
              ]}
              id={control.id}
              helperText=""
              slotProps={reportSelectSlotProps(control, false)}
            />
          )}
        </ReportFormField>
      </Box>
    </Box>
  );
  return (
    <FormProvider {...form}>
      <ReportDocumentUploadForm
        protectUpload
        accountProject={accountProject}
        title="Other Reports & Recurring Submissions"
        beforeSections={staff ? <DateReceivedField /> : undefined}
        layout={
          staff
            ? {
                ...layout,
                primary: {
                  ...layout.primary,
                  description: "The report or notification.",
                },
              }
            : layout
        }
        documentInformation={information}
        uploadedByName={uploadedByName}
        submitLabel="Submit to EAO"
        validate={validate}
        onSubmit={submit}
        onCancel={() => onClose(false)}
      />
    </FormProvider>
  );
}
