import { useState, useRef } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { DateReceivedField } from "./DateReceivedField";
import {
  DateReceivedForm,
  formatDateReceived,
  getDateReceivedError,
} from "./dateReceived";
import { Alert, Box, MenuItem, TextField } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { AccountProject } from "@/models/Project";
import { submitRequest } from "@/utils/axiosUtils";
import { useReportPhases } from "@/hooks/api/useReportPhases";
import { useGetConditions } from "@/hooks/useConditions";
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
  const dates = useForm<DateReceivedForm>({
    defaultValues: { receivedDate: null },
  });
  const client = useQueryClient();
  const [requestId] = useState(() => crypto.randomUUID());
  const uploaded = useRef(new Map<string, string>());
  const conditions = useGetConditions({
    projectId: accountProject.project.epic_guid,
    includeAttributes: true,
  });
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
  const [condition, setCondition] = useState("");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [phase, setPhase] = useState("");
  const [frequency, setFrequency] = useState("");
  const [attempted, setAttempted] = useState(false);
  const section = useRef<HTMLDivElement>(null);
  const errors = {
    condition:
      condition !== "Other" && !choices.has(condition) && "Select a condition.",
    number:
      condition === "Other" && !number.trim() && "Enter the condition number.",
    name: !name.trim() && "Enter a report name.",
    phase: !phase && "Select a phase.",
  };
  function validate() {
    setAttempted(true);
    const first = Object.entries(errors).find(([, message]) => message);
    if (first)
      section.current
        ?.querySelector<HTMLElement>(`#other-${first[0]}`)
        ?.focus();
    if (staff) {
      const message = getDateReceivedError(dates.getValues("receivedDate"));
      if (message) {
        dates.setError("receivedDate", { message }, { shouldFocus: !first });
        return false;
      }
    }
    return !first;
  }
  const propsFor = (key: keyof typeof errors, helper?: string) => ({
    id: `other-${key}`,
    required: true,
    error: attempted && !!errors[key],
    helperText: (attempted && errors[key]) || helper,
  });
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
            received_date: formatDateReceived(dates.getValues("receivedDate")!),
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
      onClose(true);
    } catch (error) {
      notify.error(
        (isAxiosError(error) && error.response?.data?.message) ||
          SUBMIT_FAILURE_MESSAGE,
      );
    }
  }
  const information = (
    <Box ref={section} sx={{ display: "grid", gap: 2, width: "100%" }}>
      <BarBlueTitle title="Document Information" bold={false} />
      {conditions.isError && (
        <Alert severity="warning">
          The condition list is unavailable. Select Other to enter the
          certificate number.
        </Alert>
      )}
      <TextField
        select
        label="Condition"
        value={condition}
        onChange={(e) => setCondition(e.target.value)}
        {...propsFor(
          "condition",
          "Select the condition this document is submitted for. Only conditions that require a management plan are listed. If the condition is not listed, select Other.",
        )}
      >
        {Array.from(choices.keys(), (label) => (
          <MenuItem key={label} value={label}>
            {label}
          </MenuItem>
        ))}
        <MenuItem value="Other">Other</MenuItem>
      </TextField>
      {condition === "Other" && (
        <TextField
          label="Condition number"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          {...propsFor(
            "number",
            "As written in your certificate, for example 11.2 or 14.3(b).",
          )}
        />
      )}
      <TextField
        label="Report Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        {...propsFor("name", "For example, Caribou Monitoring Report 2026.")}
      />
      {phases.isError && (
        <Alert severity="error">
          Could not load report phases.{" "}
          <button onClick={() => phases.refetch()}>Retry</button>
        </Alert>
      )}
      <TextField
        select
        label="Phase"
        value={phase}
        onChange={(e) => setPhase(e.target.value)}
        {...propsFor("phase")}
      >
        {(phases.data?.phases ?? []).map((p) => (
          <MenuItem key={p} value={p}>
            {p}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        label="Frequency (optional)"
        value={frequency || "No frequency"}
        onChange={(e) =>
          setFrequency(e.target.value === "No frequency" ? "" : e.target.value)
        }
      >
        {["No frequency", ...frequencies].map((f) => (
          <MenuItem key={f} value={f}>
            {f}
          </MenuItem>
        ))}
      </TextField>
    </Box>
  );
  return (
    <FormProvider {...dates}>
      <ReportDocumentUploadForm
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
