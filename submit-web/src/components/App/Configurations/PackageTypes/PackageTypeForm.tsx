import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Divider,
  FormControlLabel,
  Skeleton,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import { yupResolver } from "@hookform/resolvers/yup";
import { Controller, FormProvider, Resolver, useForm } from "react-hook-form";
import { useNavigate } from "@tanstack/react-router";
import * as yup from "yup";
import ControlledSelect from "@/components/Shared/ControlledFormFields/ControlledSelect";
import ControlledTextField from "@/components/Shared/ControlledFormFields/ControlledTextField";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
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
import { downloadExport } from "./packageTypeTransferUtils";

const LIST_PATH = "/staff/configurations/package-types";

const APPROVAL_OPTIONS = [
  { value: "A", label: "Type A: verify only", sublabel: "Staff verify each document." },
  { value: "B", label: "Type B: verify, then acknowledge", sublabel: "Staff verify each document, then acknowledge receipt." },
  { value: "C", label: "Type C: verify, acknowledge, then approve", sublabel: "Adds an approval decision." },
];

const buildSchema = (isCreate: boolean, hasPhaseRange: boolean) =>
  yup.object({
    package_type_name: isCreate
      ? yup.string().trim().required("Name is required.").max(255, "Use 255 characters or fewer.")
      : yup.string(),
    package_type_title: yup
      .string()
      .trim()
      .required("Title is required.")
      .max(255, "Use 255 characters or fewer."),
    ea_act_name: hasPhaseRange ? yup.string().required("Select an EA Act.") : yup.string(),
    work_type_name: hasPhaseRange ? yup.string().required("Select a work type.") : yup.string(),
    phase_name: hasPhaseRange ? yup.string().required("Select a start phase.") : yup.string(),
    end_phase_name: yup.string(),
    phase_label: yup.string().max(255, "Use 255 characters or fewer."),
    approval_type: yup.string().oneOf(["", "A", "B", "C"]),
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

const PackageTypeFormBody = ({
  detail,
  lookups,
  catalogFromLookups,
  existing = [],
  onDone,
}: PackageTypeFormBodyProps) => {
  const isCreate = !detail;
  const locked = Boolean(detail?.locked);
  const hasPhaseRange = isCreate || detail?.start_phase_id != null;

  const initialValues = useMemo(
    () => (detail ? valuesFromDetail(detail) : emptyFormValues()),
    [detail],
  );
  const schema = useMemo(() => buildSchema(isCreate, hasPhaseRange), [isCreate, hasPhaseRange]);
  const methods = useForm<PackageTypeFormValues>({
    resolver: yupResolver(schema) as unknown as Resolver<PackageTypeFormValues>,
    mode: "onSubmit",
    values: initialValues,
  });
  const { handleSubmit, control, setError, formState } = methods;

  // Item types created or changed on this screen, until the lookups refetch.
  const [localItemTypes, setLocalItemTypes] = useState<Record<number, AdminItemType>>({});
  const catalog = useMemo(() => {
    const byId = new Map(catalogFromLookups.map((item) => [item.id, item]));
    detail?.item_types.forEach((item) => {
      if (!byId.has(item.id)) byId.set(item.id, item);
    });
    Object.values(localItemTypes).forEach((item) => byId.set(item.id, item));
    return Array.from(byId.values());
  }, [catalogFromLookups, detail, localItemTypes]);
  const inUseIds = useMemo(
    () => new Set(detail?.item_types.filter((item) => item.in_use).map((item) => item.id)),
    [detail],
  );
  const rememberItemType = (item: AdminItemType) =>
    setLocalItemTypes((current) => ({ ...current, [item.id]: item }));

  const { mutate: createPackageType, isPending: creating } = useCreatePackageType();
  const { mutate: updatePackageType, isPending: updating } = useUpdatePackageType();
  const { mutate: exportPackageType, isPending: exporting } = useExportPackageType();
  const saving = creating || updating;

  const onSubmit = (formValues: PackageTypeFormValues) => {
    if (!detail) {
      if (findDuplicate(formValues, existing)) {
        setError("package_type_name", {
          message: "A package type with this name and phase range already exists. Edit it instead.",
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
            notify.error(getApiErrorMessage(error, "Failed to create the package type")),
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
            notify.warning(`Package type saved. ${warnings.join(" ")}`, 10000);
          } else {
            notify.success("Package type saved");
          }
          onDone();
        },
        onError: (error: unknown) =>
          notify.error(getApiErrorMessage(error, "Failed to save the package type")),
      },
    );
  };

  const exportConfiguration = () => {
    if (!detail) return;
    exportPackageType(
      { packageTypeId: detail.id },
      {
        onSuccess: (file: PackageTypeExport) => downloadExport(file),
        onError: (error: unknown) =>
          notify.error(getApiErrorMessage(error, "Failed to export the package type")),
      },
    );
  };

  return (
    <FormProvider {...methods}>
      <Box component="form" noValidate onSubmit={handleSubmit(onSubmit)} aria-label="Package type">
        <Stack spacing={3}>
          {locked && (
            <Alert severity="info">
              {detail?.package_count} package(s) already use this package type, so its approval type,
              versioning, phase range and item types that packages contain cannot be changed.
            </Alert>
          )}

          <Box>
            <Typography variant="h6" sx={{ mb: 2 }}>
              Details
            </Typography>
            <Stack spacing={1}>
              <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                <ControlledTextField
                  name="package_type_name"
                  label="Name"
                  helperText={
                    isCreate
                      ? "Cannot be changed later. Some names, such as IPD and Additional Information, carry built-in behavior."
                      : "The name cannot be changed."
                  }
                  disabled={!isCreate}
                  fullWidth
                />
                <ControlledTextField
                  name="package_type_title"
                  label="Title"
                  helperText="Shown to proponents."
                  fullWidth
                />
              </Stack>
              <ControlledTextField
                name="phase_label"
                label="Phase label"
                helperText="Text shown to proponents for the phase range, for example Readiness Decision."
                fullWidth
              />
              <ControlledSelect
                name="approval_type"
                label="Approval type"
                placeholder="None"
                options={APPROVAL_OPTIONS}
                disabled={locked}
                fullWidth
              />
              <Stack direction="row" spacing={3}>
                <Controller
                  control={control}
                  name="versioning_enabled"
                  render={({ field: { value, onChange } }) => (
                    <FormControlLabel
                      label="Versioning enabled"
                      control={
                        <Switch
                          checked={Boolean(value)}
                          onChange={(event) => onChange(event.target.checked)}
                          disabled={locked}
                        />
                      }
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="mandatory"
                  render={({ field: { value, onChange } }) => (
                    <FormControlLabel
                      label="Created automatically (mandatory)"
                      control={
                        <Switch
                          checked={Boolean(value)}
                          onChange={(event) => onChange(event.target.checked)}
                        />
                      }
                    />
                  )}
                />
              </Stack>
              <Typography variant="caption" sx={{ display: "block" }}>
                A mandatory package is created for a work when it enters the start or end phase. Works
                already in the phase receive it on their next phase sync.
              </Typography>
              <ControlledTextField
                name="success_message"
                label="Success message"
                helperText="Shown after submission. Use {{contact_email}} to insert the EAO contact email."
                multiline
                minRows={3}
                fullWidth
              />
            </Stack>
          </Box>

          <Divider />
          {hasPhaseRange ? (
            <PhaseRangeFields lookups={lookups} disabled={locked} />
          ) : (
            <Alert severity="info">
              This package type is not tied to a phase range, so there are no phases to configure.
            </Alert>
          )}

          <Divider />
          <ItemTypesEditor
            catalog={catalog}
            inUseIds={inUseIds}
            fixed={Boolean(detail?.item_types_fixed)}
            error={formState.errors.item_types?.message ?? formState.errors.item_types?.root?.message}
            onItemTypeCreated={rememberItemType}
            onItemTypeUpdated={rememberItemType}
          />

          <Stack direction="row" spacing={2} sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
            <LoadingButton type="submit" variant="contained" loading={saving}>
              {isCreate ? "Create package type" : "Save changes"}
            </LoadingButton>
            <Button variant="outlined" onClick={onDone} disabled={saving}>
              Cancel
            </Button>
            {!isCreate && (
              <>
                <LoadingButton variant="outlined" onClick={exportConfiguration} loading={exporting}>
                  Export JSON
                </LoadingButton>
                <Typography variant="caption">
                  Exports the saved configuration, including item type upload layouts, by name and without
                  database ids. Import it from the package types list in another environment.
                </Typography>
              </>
            )}
          </Stack>
        </Stack>
      </Box>
    </FormProvider>
  );
};
