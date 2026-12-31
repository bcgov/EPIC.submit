import { Dispatch, SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { useNavigate } from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import { openModal } from "@/components/Shared/Modals/modalStore";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { SubmitLink } from "@/components/Shared/Text/SubmitLink";
import { useCreateItemType } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType, ItemTypeMethod } from "@/models/PackageTypeAdmin";
import { getApiErrorMessage } from "@/utils/apiError";
import { ConfigField } from "../ConfigField";
import {
  cleanUploadConfig,
  defaultUploadConfig,
  hasUploadConfigErrors,
  validateUploadConfig,
} from "../PackageTypes/uploadConfigUtils";
import {
  EditorConfig,
  ITEM_TYPES_PATH,
  METHOD_LABEL,
  focusFirstInvalid,
  toEditorConfig,
} from "./itemTypeFormUtils";
import { ItemTypePreviewButton } from "../Preview/ItemTypePreviewButton";
import { UploadLayoutFields } from "./UploadLayoutFields";

// 36px between fields; no BC Design token has this value.
const FIELD_SPACING = 4.5;
const BLANK = "";
const DEFAULT_METHOD: ItemTypeMethod = "DOCUMENT_UPLOAD";
const NAME_MAX_LENGTH = 255;

const FORM_WARNING =
  "A form item type needs a form built into the application. Without one, the section opens an empty page for proponents and holders.";

type NewItemTypeFormProps = Readonly<{
  /** Every existing item type: their names are taken, and any of them can be copied. */
  itemTypes: AdminItemType[];
}>;

const readOnlySx = { color: BCDesignTokens.typographyColorPrimary };

/** Create an item type. Nothing is saved until Create item type. */
export const NewItemTypeForm = ({ itemTypes }: NewItemTypeFormProps) => {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [startFromId, setStartFromId] = useState<number | typeof BLANK>(BLANK);
  const [method, setMethod] = useState<ItemTypeMethod>(DEFAULT_METHOD);
  const [continued, setContinued] = useState(false);
  const [config, setConfig] = useState<EditorConfig | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const formRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const { mutate: createItemType, isPending } = useCreateItemType();

  const source = itemTypes.find((itemType) => itemType.id === startFromId);
  const effectiveMethod = source ? source.submission_method : method;
  const trimmed = name.trim();
  const nameError = (() => {
    if (!trimmed) return "Name is required.";
    if (trimmed.length > NAME_MAX_LENGTH) return "Use 255 characters or fewer.";
    if (itemTypes.some((existing) => existing.name.toLowerCase() === trimmed.toLowerCase())) {
      return "An item type with this name already exists.";
    }
    return undefined;
  })();
  const layoutErrors = useMemo(() => validateUploadConfig(config ?? { sections: [] }, []), [config]);
  const hasLayout = continued && effectiveMethod === "DOCUMENT_UPLOAD" && config !== null;
  const blocked = Boolean(nameError) || (hasLayout && hasUploadConfigErrors(layoutErrors));
  const dirty = Boolean(name) || startFromId !== BLANK || method !== DEFAULT_METHOD || continued;

  // The layout section only renders while a config exists, so updates always have a current value.
  const updateConfig: Dispatch<SetStateAction<EditorConfig>> = (update) =>
    setConfig((current) => {
      if (!current) return current;
      return typeof update === "function" ? update(current) : update;
    });

  useEffect(() => {
    if (focusRequest) focusFirstInvalid(formRef.current, alertRef.current);
  }, [focusRequest]);

  const handleContinue = () => {
    if (effectiveMethod === "DOCUMENT_UPLOAD") {
      setConfig(toEditorConfig(source?.upload_config ?? defaultUploadConfig(trimmed)));
    }
    setContinued(true);
  };

  const startOver = () =>
    openModal(
      <ConfirmationModal
        title="Start over?"
        description="The upload layout below will be cleared."
        confirmText="Start over"
        cancelText="Keep editing"
        onConfirm={() => {
          setContinued(false);
          setConfig(null);
          setShowErrors(false);
          setServerError(null);
        }}
      />,
    );

  const leave = () => navigate({ to: ITEM_TYPES_PATH });
  const cancel = () => {
    if (!dirty) {
      leave();
      return;
    }
    openModal(
      <ConfirmationModal
        title="Leave without saving?"
        description="This item type won't be created."
        confirmText="Leave without saving"
        cancelText="Keep editing"
        onConfirm={leave}
      />,
    );
  };

  const create = () => {
    setServerError(null);
    if (blocked) {
      setShowErrors(true);
      setFocusRequest((count) => count + 1);
      return;
    }
    createItemType(
      {
        data: {
          name: trimmed,
          submission_method: effectiveMethod,
          ...(hasLayout && config ? { upload_config: cleanUploadConfig(config) } : {}),
        },
      },
      {
        onSuccess: () => {
          notify.success("Item type created");
          leave();
        },
        onError: (error: unknown) => {
          setServerError(getApiErrorMessage(error, "Failed to create the item type"));
          setFocusRequest((count) => count + 1);
        },
      },
    );
  };

  const showErrorAlert = Boolean(serverError) || (showErrors && blocked);

  return (
    <Box ref={formRef} component="form" noValidate aria-label="New item type" onSubmit={(event) => event.preventDefault()}>
      <Stack spacing={FIELD_SPACING}>
        <Alert severity="warning">
          Item types are saved as soon as you create them, and they can&apos;t be renamed or deleted. Check
          the name first. A copy is independent: later changes to either item type don&apos;t affect the
          other. A new document upload item type starts with one main upload section. Change it with Edit
          upload layout.
        </Alert>
        <Box>
          <BarBlueTitle title="Details" />
          <Stack spacing={FIELD_SPACING} sx={{ mt: 3 }}>
            <ConfigField
              name="name"
              label="Name"
              error={showErrors ? nameError : undefined}
              helperText="Shown to proponents and holders as the section name. Can't be changed later."
            >
              {(field) => (
                <TextField
                  id={field.id}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  error={showErrors && Boolean(nameError)}
                  slotProps={{ htmlInput: { "aria-describedby": field.describedBy || undefined } }}
                  fullWidth
                />
              )}
            </ConfigField>
            <ConfigField
              name="start_from"
              label="Start from"
              helperText={
                continued ? undefined : "Copy the method and upload layout of an existing item type, or start blank."
              }
            >
              {({ id, labelId, describedBy }) =>
                continued ? (
                  <Stack direction="row" spacing={2} sx={{ alignItems: "baseline" }}>
                    <Typography id={id} sx={readOnlySx}>
                      {source ? source.name : "Blank"}
                    </Typography>
                    <SubmitLink
                      component="button"
                      type="button"
                      onClick={startOver}
                      sx={{ textDecoration: "underline", color: BCDesignTokens.typographyColorLink }}
                    >
                      Start over
                    </SubmitLink>
                  </Stack>
                ) : (
                  <TextField
                    select
                    value={startFromId}
                    onChange={(event) =>
                      setStartFromId(event.target.value === BLANK ? BLANK : Number(event.target.value))
                    }
                    slotProps={{
                      select: {
                        labelId,
                        displayEmpty: true,
                        SelectDisplayProps: { "aria-describedby": describedBy || undefined },
                      },
                    }}
                    fullWidth
                  >
                    <MenuItem value={BLANK}>Blank</MenuItem>
                    {itemTypes.map((itemType) => (
                      <MenuItem key={itemType.id} value={itemType.id}>
                        {itemType.name}
                      </MenuItem>
                    ))}
                  </TextField>
                )
              }
            </ConfigField>
            {(continued || !source) && (
              <ConfigField
                name="submission_method"
                label="Submission method"
                helperText={
                  continued ? undefined : "Can be changed later only while no package contains the item type."
                }
              >
                {({ id, labelId, describedBy }) =>
                  continued ? (
                    <Typography id={id} sx={readOnlySx}>
                      {METHOD_LABEL[effectiveMethod]}
                    </Typography>
                  ) : (
                    <TextField
                      select
                      value={method}
                      onChange={(event) => setMethod(event.target.value as ItemTypeMethod)}
                      slotProps={{
                        select: {
                          labelId,
                          SelectDisplayProps: { "aria-describedby": describedBy || undefined },
                        },
                      }}
                      fullWidth
                    >
                      {(Object.keys(METHOD_LABEL) as ItemTypeMethod[]).map((value) => (
                        <MenuItem key={value} value={value}>
                          {METHOD_LABEL[value]}
                        </MenuItem>
                      ))}
                    </TextField>
                  )
                }
              </ConfigField>
            )}
            {!continued && (
              <Box>
                <Button variant="outlined" onClick={handleContinue}>
                  Continue
                </Button>
              </Box>
            )}
          </Stack>
        </Box>

        {hasLayout && config && (
          <UploadLayoutFields
            config={config}
            onChange={updateConfig}
            errors={layoutErrors}
            showErrors={showErrors}
          />
        )}
        {continued && effectiveMethod === "FORM_SUBMISSION" && <Alert severity="warning">{FORM_WARNING}</Alert>}

        {showErrorAlert && (
          <Alert severity="error" ref={alertRef} tabIndex={-1}>
            {serverError ?? "Fix the fields marked in red before you save."}
            {!serverError &&
              hasLayout &&
              layoutErrors.general.map((message) => <div key={message}>{message}</div>)}
          </Alert>
        )}
        <Stack direction="row" spacing={2}>
          {continued && (
            <LoadingButton variant="contained" onClick={create} loading={isPending}>
              Create item type
            </LoadingButton>
          )}
          <Button variant="outlined" onClick={cancel} disabled={isPending}>
            Cancel
          </Button>
          {hasLayout && config && <ItemTypePreviewButton name={trimmed} config={config} />}
        </Stack>
      </Stack>
    </Box>
  );
};
