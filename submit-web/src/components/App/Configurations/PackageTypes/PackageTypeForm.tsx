import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, Skeleton, Stack, Switch, Typography } from "@mui/material";
import { yupResolver } from "@hookform/resolvers/yup";
import { Controller, FormProvider, Resolver, useForm } from "react-hook-form";
import { useNavigate } from "@tanstack/react-router";
import * as yup from "yup";
import ControlledSelect from "@/components/Shared/ControlledFormFields/ControlledSelect";
import ControlledTextField from "@/components/Shared/ControlledFormFields/ControlledTextField";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import { openModal } from "@/components/Shared/Modals/modalStore";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import {
  useCreatePackageType,
  useExportPackageType,
  useGetAdminPackageType,
  useGetAdminPackageTypes,
  useGetPackageTypeLookups,
  useUpdatePackageType,
} from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType, PackageTypeAdminDetail, PackageTypeExport } from "@/models/PackageTypeAdmin";
import { getApiErrorMessage } from "@/utils/apiError";
import { ConfigField } from "../ConfigField";
import { selectSlotProps, textSlotProps } from "../configFieldUtils";
import { PackageTypePreview, PreviewItem } from "../Preview/PackageTypePreview";
import { PreviewDialog } from "../Preview/PreviewDialog";
import { ItemTypesEditor } from "./ItemTypesEditor";
import { PhaseRangeFields } from "./PhaseRangeFields";
import {
  PackageTypeFormValues,
  buildCreatePayload,
  buildUpdatePayload,
  emptyFormValues,
  findDuplicate,
  valuesFromDetail,
} from "./packageTypeFormUtils";
import { PackageTypeNotice, usePackageTypeNoticeStore } from "./packageTypeNoticeStore";
import { downloadExport } from "./packageTypeTransferUtils";

const LIST_PATH = "/staff/configurations/package-types";
// 36px between fields; no BC Design token has this value.
const FIELD_SPACING = 4.5;

const APPROVAL_OPTIONS = [
  { value: "", label: "None" },
  {
    value: "A",
    label: "Type A: verify and acknowledge optional",
    sublabel: "Staff verify each document. Acknowledging receipt is optional.",
  },
  { value: "B", label: "Type B: verify, then acknowledge", sublabel: "Staff verify each document, then acknowledge receipt." },
  { value: "C", label: "Type C: verify, acknowledge, then approve", sublabel: "Adds an approval decision." },
];

const APPROVAL_VERSIONING_MESSAGE =
  "Choose an approval type, or turn off versioning. Staff can't verify documents in a versioned package with no approval type.";

const buildSchema = (isCreate: boolean, hasPhaseRange: boolean, locked: boolean) =>
  yup.object({
    package_type_name: isCreate
      ? yup.string().trim().required("System name is required.").max(255, "Use 255 characters or fewer.")
      : yup.string(),
    package_type_title: yup
      .string()
      .trim()
      .required("Title is required.")
      .max(255, "Use 255 characters or fewer."),
    ea_act_name: hasPhaseRange ? yup.string().required("Select an EA Act.") : yup.string(),
    work_type_name: hasPhaseRange ? yup.string().required("Select a work type.") : yup.string(),
    phase_names: hasPhaseRange
      ? yup.array().of(yup.string().required()).min(1, "Select at least one phase.").required("Select at least one phase.")
      : yup.array().of(yup.string().required()),
    phase_label: yup.string().max(255, "Use 255 characters or fewer."),
    approval_type: yup
      .string()
      .oneOf(["", "A", "B", "C"])
      .test("approval-with-versioning", APPROVAL_VERSIONING_MESSAGE, function checkApproval(value) {
        if (!hasPhaseRange || locked) return true;
        return !(this.parent.versioning_enabled && !value);
      }),
    versioning_enabled: yup.boolean().required(),
    mandatory: yup.boolean().required(),
    success_message: yup.string(),
    item_types: yup
      .array()
      .of(
        yup.object({
          item_type_id: yup.number().required(),
          is_required: yup.boolean().required(),
        }),
      )
      .min(1, "Add at least one item type.")
      .required("Add at least one item type."),
  });

type PackageTypeFormProps = Readonly<{
  /** Omit to create a package type. */
  packageTypeId?: number;
}>;

export const PackageTypeForm = ({ packageTypeId }: PackageTypeFormProps) => {
  const isCreate = packageTypeId === undefined;
  const navigate = useNavigate();
  const { data: lookups, isPending: lookupsPending } = useGetPackageTypeLookups();
  const { data: detail, isPending: detailPending, isError: detailError } =
    useGetAdminPackageType(packageTypeId);
  const { data: existing = [] } = useGetAdminPackageTypes();

  if (lookupsPending || (!isCreate && detailPending)) {
    return <Skeleton variant="rectangular" height={320} data-testid="package-type-form-loading" />;
  }
  if (!isCreate && (detailError || !detail)) {
    return <Alert severity="error">The package type could not be loaded.</Alert>;
  }
  return (
    <PackageTypeFormBody
      key={packageTypeId ?? "new"}
      detail={detail}
      catalogFromLookups={lookups?.item_types ?? []}
      lookups={lookups}
      existing={existing}
      onDone={() => navigate({ to: LIST_PATH })}
    />
  );
};

type PackageTypeFormBodyProps = Readonly<{
  detail?: PackageTypeAdminDetail;
  lookups: ReturnType<typeof useGetPackageTypeLookups>["data"];
  catalogFromLookups: AdminItemType[];
  existing: ReturnType<typeof useGetAdminPackageTypes>["data"];
  onDone: () => void;
}>;

const packagesUse = (count: number) =>
  count === 1 ? "1 package uses" : `${count} packages use`;

const PackageTypeFormBody = ({
  detail,
  lookups,
  catalogFromLookups,
  existing = [],
  onDone,
}: PackageTypeFormBodyProps) => {
  const isCreate = !detail;
  const locked = Boolean(detail?.locked);
  const hasPhaseRange = isCreate || (detail?.phases.length ?? 0) > 0;
  const initialValues = useMemo(
    () => (detail ? valuesFromDetail(detail) : emptyFormValues()),
    [detail],
  );
  const schema = useMemo(
    () => buildSchema(isCreate, hasPhaseRange, locked),
    [isCreate, hasPhaseRange, locked],
  );
  const methods = useForm<PackageTypeFormValues>({
    resolver: yupResolver(schema) as unknown as Resolver<PackageTypeFormValues>,
    mode: "onSubmit",
    values: initialValues,
  });
  const { handleSubmit, control, setError, trigger, formState } = methods;
  // Read during render so react-hook-form tracks it.
  const { isDirty, isSubmitted } = formState;
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Warnings from a save or an import stay on the page until they are closed.
  const [notice, setNotice] = useState<PackageTypeNotice | null>(null);
  // The values the preview shows, taken from the form when it opens; null while it is closed.
  const [previewValues, setPreviewValues] = useState<PackageTypeFormValues | null>(null);
  const takeNotice = usePackageTypeNoticeStore((state) => state.takeNotice);
  useEffect(() => {
    const pending = takeNotice();
    if (pending) setNotice(pending);
  }, [takeNotice]);
  const noticeRef = useRef<HTMLDivElement>(null);
  // Bring the saved-with-warnings notice into view and focus, so it is read before anything else.
  useEffect(() => {
    if (!notice || !noticeRef.current) return;
    noticeRef.current.scrollIntoView?.({ behavior: "smooth", block: "start" });
    noticeRef.current.focus();
  }, [notice]);

  const catalog = useMemo(() => {
    const byId = new Map(catalogFromLookups.map((item) => [item.id, item]));
    detail?.item_types.forEach((item) => {
      if (!byId.has(item.id)) byId.set(item.id, item);
    });
    return Array.from(byId.values());
  }, [catalogFromLookups, detail]);
  const inUseIds = useMemo(
    () => new Set(detail?.item_types.filter((item) => item.in_use).map((item) => item.id)),
    [detail],
  );

  const { mutate: createPackageType, isPending: creating } = useCreatePackageType();
  const { mutate: updatePackageType, isPending: updating } = useUpdatePackageType();
  const { mutate: exportPackageType, isPending: exporting } = useExportPackageType();
  const saving = creating || updating;

  const onSubmit = (formValues: PackageTypeFormValues) => {
    setErrorMessage(null);
    if (!detail) {
      if (findDuplicate(formValues, existing)) {
        setError("package_type_name", {
          message: "A package type with this system name and these phases already exists. Edit it instead.",
        });
        return;
      }
      createPackageType(
        { data: buildCreatePayload(formValues) },
        {
          onSuccess: () => {
            notify.success("Package type created");
            onDone();
          },
          onError: (error: unknown) =>
            setErrorMessage(getApiErrorMessage(error, "Failed to create the package type")),
        },
      );
      return;
    }
    updatePackageType(
      {
        packageTypeId: detail.id,
        data: buildUpdatePayload(formValues, { locked, hasPhaseRange }),
      },
      {
        onSuccess: (updated: PackageTypeAdminDetail) => {
          const warnings = updated?.warnings ?? [];
          if (warnings.length) {
            // Stay on the page so the warnings are read before leaving.
            setNotice({ heading: "Package type saved.", warnings });
            return;
          }
          notify.success("Package type saved");
          onDone();
        },
        onError: (error: unknown) =>
          setErrorMessage(getApiErrorMessage(error, "Failed to save the package type")),
      },
    );
  };

  const exportConfiguration = () => {
    if (!detail) return;
    setErrorMessage(null);
    exportPackageType(
      { packageTypeId: detail.id },
      {
        onSuccess: (file: PackageTypeExport) => {
          downloadExport(file);
          notify.success("Configuration file downloaded");
        },
        onError: (error: unknown) =>
          setErrorMessage(getApiErrorMessage(error, "Failed to export the package type")),
      },
    );
  };

  const cancel = () => {
    if (!isDirty) {
      onDone();
      return;
    }
    openModal(
      <ConfirmationModal
        title="Leave without saving?"
        description="Your changes to this package type will be lost."
        confirmText="Leave without saving"
        cancelText="Keep editing"
        onConfirm={onDone}
      />,
    );
  };

  return (
    <FormProvider {...methods}>
      <Box component="form" noValidate onSubmit={handleSubmit(onSubmit)} aria-label="Package type">
        <Stack spacing={FIELD_SPACING}>
          {notice && (
            <Alert severity="warning" onClose={() => setNotice(null)} ref={noticeRef} tabIndex={-1}>
              <Typography>{notice.heading}</Typography>
              {notice.warnings.map((warning) => (
                <Typography key={warning}>{warning}</Typography>
              ))}
            </Alert>
          )}
          {locked && (
            <Alert severity="info">
              {packagesUse(detail?.package_count ?? 0)} this package type. You can't change its approval
              type, versioning or phases, or remove item types those packages contain.
            </Alert>
          )}
          <Box>
            <BarBlueTitle title="Details" />
            <Stack spacing={FIELD_SPACING} sx={{ mt: 3 }}>
              <ConfigField
                name="package_type_name"
                label="System name"
                controlShowsError
                helperText={
                  isCreate
                    ? "Can't be changed or deleted later. Don't use Report, Management Plan or IEM. Use IPD or Additional Information only for a package type that should work like the existing one."
                    : "The system name can't be changed."
                }
              >
                {(field) => (
                  <ControlledTextField
                    name="package_type_name"
                    id={field.id}
                    helperText=""
                    disabled={!isCreate}
                    slotProps={textSlotProps(field)}
                    fullWidth
                  />
                )}
              </ConfigField>
              <ConfigField
                name="package_type_title"
                label="Title"
                controlShowsError
                helperText="Shown to proponents and holders, for example in New Submission and as the name of new packages."
              >
                {(field) => (
                  <ControlledTextField
                    name="package_type_title"
                    id={field.id}
                    helperText=""
                    slotProps={textSlotProps(field)}
                    fullWidth
                  />
                )}
              </ConfigField>
              <ConfigField
                name="phase_label"
                label="Phase label"
                optional
                controlShowsError
                helperText={`Shown to proponents as "Submitting documents for [phase label]", for example Readiness Decision. Leave blank to show the EPIC.track phase name.`}
              >
                {(field) => (
                  <ControlledTextField
                    name="phase_label"
                    id={field.id}
                    helperText=""
                    slotProps={textSlotProps(field)}
                    fullWidth
                  />
                )}
              </ConfigField>
              <ConfigField
                name="approval_type"
                label="Approval type"
                helperText="How staff review documents in this package type. Can't be changed once packages exist."
              >
                {(field) => (
                  <ControlledSelect
                    name="approval_type"
                    options={APPROVAL_OPTIONS}
                    clearable={false}
                    helperText=""
                    disabled={locked}
                    slotProps={selectSlotProps(field, APPROVAL_OPTIONS)}
                    fullWidth
                  />
                )}
              </ConfigField>
              <ConfigField
                name="versioning_enabled"
                label="Versioning enabled"
                helperText="Lets proponents withdraw a submission and lets staff ask for a new version, for example after Not Approved. Can't be changed once packages exist."
              >
                {({ labelId, describedBy }) => (
                  <Controller
                    control={control}
                    name="versioning_enabled"
                    render={({ field: { value, onChange } }) => (
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                        <Switch
                          checked={Boolean(value)}
                          onChange={(event) => {
                            onChange(event.target.checked);
                            if (isSubmitted) trigger("approval_type");
                          }}
                          disabled={locked}
                          slotProps={{
                            input: {
                              "aria-labelledby": labelId,
                              "aria-describedby": describedBy || undefined,
                            },
                          }}
                        />
                        <span>{value ? "On" : "Off"}</span>
                      </Stack>
                    )}
                  />
                )}
              </ConfigField>
              <ConfigField
                name="mandatory"
                label="Created automatically (mandatory)"
                helperText="EPIC.submit creates one package of this type for each onboarded work when the work enters one of its phases. Works already in one of the phases get it the next time EPIC.submit updates from EPIC.track. Proponents confirm before they submit it as their official submission."
              >
                {({ labelId, describedBy }) => (
                  <Controller
                    control={control}
                    name="mandatory"
                    render={({ field: { value, onChange } }) => (
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                        <Switch
                          checked={Boolean(value)}
                          onChange={(event) => onChange(event.target.checked)}
                          slotProps={{
                            input: {
                              "aria-labelledby": labelId,
                              "aria-describedby": describedBy || undefined,
                            },
                          }}
                        />
                        <span>{value ? "On" : "Off"}</span>
                      </Stack>
                    )}
                  />
                )}
              </ConfigField>
              <ConfigField
                name="success_message"
                label="Success message"
                optional
                fullWidth
                controlShowsError
                helperText="Shown to proponents and holders after they submit. Type {{contact_email}} to add the EAO contact email as a link."
              >
                {(field) => (
                  <ControlledTextField
                    name="success_message"
                    id={field.id}
                    helperText=""
                    multiline
                    minRows={3}
                    slotProps={textSlotProps(field)}
                    fullWidth
                  />
                )}
              </ConfigField>
            </Stack>
          </Box>
          {hasPhaseRange ? (
            <PhaseRangeFields lookups={lookups} disabled={locked} />
          ) : (
            <Alert severity="info">
              This package type is not tied to any phases, so there are no phases to configure.
            </Alert>
          )}
          <ItemTypesEditor
            catalog={catalog}
            inUseIds={inUseIds}
            fixed={Boolean(detail?.item_types_fixed)}
            locked={locked}
            error={formState.errors.item_types?.message ?? formState.errors.item_types?.root?.message}
          />
          {errorMessage && <Alert severity="error">{errorMessage}</Alert>}
          <Stack direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
            <LoadingButton type="submit" variant="contained" loading={saving}>
              {isCreate ? "Create package type" : "Save changes"}
            </LoadingButton>
            <Button variant="outlined" onClick={cancel} disabled={saving}>
              Cancel
            </Button>
            <Button variant="outlined" onClick={() => setPreviewValues(methods.getValues())}>
              Preview package
            </Button>
            {!isCreate && (
              <>
                <LoadingButton variant="outlined" onClick={exportConfiguration} loading={exporting}>
                  Export configuration
                </LoadingButton>
                <Typography variant="caption">
                  Downloads this package type's saved settings, including upload layouts, as a file. Import
                  the file on the Package Types tab of another environment.
                </Typography>
              </>
            )}
          </Stack>
        </Stack>
      </Box>
      {previewValues && (
        <PreviewDialog
          open
          title={`Preview: ${previewValues.package_type_title || previewValues.package_type_name || "New package type"}`}
          onClose={() => setPreviewValues(null)}
        >
          <PackageTypePreview
            typeName={previewValues.package_type_name}
            title={previewValues.package_type_title}
            phaseLabel={previewValues.phase_label}
            phaseName={hasPhaseRange ? (previewValues.phase_names[0] ?? null) : null}
            approvalType={previewValues.approval_type}
            items={previewValues.item_types.flatMap((entry): PreviewItem[] => {
              const itemType = catalog.find((item) => item.id === entry.item_type_id);
              return itemType ? [{ itemType, isRequired: entry.is_required }] : [];
            })}
          />
        </PreviewDialog>
      )}
    </FormProvider>
  );
};
