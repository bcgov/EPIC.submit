import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { useNavigate } from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import ConfirmationModal from "@/components/Shared/Modals/ConfirmationModal";
import { openModal } from "@/components/Shared/Modals/modalStore";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { useUpdateItemType } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { getApiErrorMessage } from "@/utils/apiError";
import { ConfigField } from "../ConfigField";
import { ChangeMethodDialog } from "../PackageTypes/ChangeMethodDialog";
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
  methodLockReason,
  toEditorConfig,
} from "./itemTypeFormUtils";
import { ItemTypePreviewButton } from "../Preview/ItemTypePreviewButton";
import { LockableButton } from "./LockableButton";
import { UploadLayoutFields } from "./UploadLayoutFields";

// 36px between fields; no BC Design token has this value.
const FIELD_SPACING = 4.5;

const FORM_WARNING =
  "A form item type needs a form built into the application. Without one, the section opens an empty page for proponents and holders.";

type EditItemTypeFormProps = Readonly<{ itemType: AdminItemType }>;

const readOnlySx = { color: BCDesignTokens.typographyColorPrimary };

/**
 * Edit the upload layout of an item type. The name never changes; the method changes in a dialog.
 * Remount it (key) when the method or the saved layout changes, so the layout below starts again.
 */
export const EditItemTypeForm = ({ itemType }: EditItemTypeFormProps) => {
  const navigate = useNavigate();
  const isUpload = itemType.submission_method === "DOCUMENT_UPLOAD";
  const [config, setConfig] = useState<EditorConfig>(() =>
    toEditorConfig(itemType.upload_config ?? defaultUploadConfig(itemType.name)),
  );
  const [dirty, setDirty] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [changingMethod, setChangingMethod] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const { mutate: updateItemType, isPending } = useUpdateItemType();

  const errors = useMemo(
    () => validateUploadConfig(config, itemType.used_folders),
    [config, itemType.used_folders],
  );
  const sharedWith = itemType.package_types.map((usage) => usage.title || usage.name);
  const hasDocuments = itemType.used_folders.length > 0;
  const leave = () => navigate({ to: ITEM_TYPES_PATH });

  useEffect(() => {
    if (focusRequest) focusFirstInvalid(formRef.current, alertRef.current);
  }, [focusRequest]);

  const updateConfig: typeof setConfig = (update) => {
    setDirty(true);
    setConfig(update);
  };

  const reportError = (error: unknown, fallback: string) => {
    setServerError(getApiErrorMessage(error, fallback));
    setFocusRequest((count) => count + 1);
  };

  const save = () => {
    setServerError(null);
    if (hasUploadConfigErrors(errors)) {
      setShowErrors(true);
      setFocusRequest((count) => count + 1);
      return;
    }
    updateItemType(
      { itemTypeId: itemType.id, data: { upload_config: cleanUploadConfig(config) } },
      {
        onSuccess: () => {
          notify.success("Upload layout saved");
          leave();
        },
        onError: (error: unknown) => reportError(error, "Failed to save the upload layout"),
      },
    );
  };

  const removeLayout = () =>
    openModal(
      <ConfirmationModal
        title="Remove the upload layout?"
        description={
          `Proponents and holders won't be able to upload files to ${itemType.name} until a new layout is saved.` +
          (sharedWith.length
            ? ` This affects every package type that uses it: ${sharedWith.join(", ")}.`
            : "")
        }
        confirmText="Remove layout"
        confirmButtonColor="error"
        cancelText="Cancel"
        onConfirm={() => {
          setServerError(null);
          updateItemType(
            { itemTypeId: itemType.id, data: { upload_config: null } },
            {
              onSuccess: () => notify.success("Upload layout removed"),
              onError: (error: unknown) => reportError(error, "Failed to remove the upload layout"),
            },
          );
        }}
      />,
    );

  const cancel = () => {
    if (!dirty) {
      leave();
      return;
    }
    openModal(
      <ConfirmationModal
        title="Leave without saving?"
        description="Your changes to this item type will be lost."
        confirmText="Leave without saving"
        cancelText="Keep editing"
        onConfirm={leave}
      />,
    );
  };

  const showErrorAlert = Boolean(serverError) || (showErrors && hasUploadConfigErrors(errors));

  return (
    <Box ref={formRef} component="form" noValidate aria-label="Edit item type" onSubmit={(event) => event.preventDefault()}>
      <Stack spacing={FIELD_SPACING}>
        {(sharedWith.length > 0 || (isUpload && !itemType.upload_config) || hasDocuments) && (
          <Stack spacing={2}>
            {sharedWith.length > 0 && (
              <Alert severity="info">
                Used by {sharedWith.join(", ")}. Changes apply to every package type that uses this item type.
              </Alert>
            )}
            {isUpload && !itemType.upload_config && (
              <Alert severity="warning">
                This item type has no upload layout yet, so proponents and holders can&apos;t upload files to
                it. Check the layout below, then select Save changes.
              </Alert>
            )}
            {hasDocuments && (
              <Alert severity="info">
                Documents were already uploaded to {itemType.used_folders.map((used) => used.folder).join(", ")}.
                Those folders and their roles are locked.
              </Alert>
            )}
          </Stack>
        )}
        <Box>
          <BarBlueTitle title="Details" />
          <Stack spacing={FIELD_SPACING} sx={{ mt: 3 }}>
            <ConfigField name="name" label="Name" helperText="Item type names can't be changed.">
              {({ id, describedBy }) => (
                <Typography id={id} aria-describedby={describedBy || undefined} sx={readOnlySx}>
                  {itemType.name}
                </Typography>
              )}
            </ConfigField>
            <ConfigField name="submission_method" label="Submission method">
              {({ id }) => (
                <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                  <Typography id={id} sx={readOnlySx}>
                    {METHOD_LABEL[itemType.submission_method]}
                  </Typography>
                  <LockableButton
                    lockedReason={methodLockReason(itemType)}
                    onClick={() => setChangingMethod(true)}
                  >
                    Change method
                  </LockableButton>
                </Stack>
              )}
            </ConfigField>
          </Stack>
        </Box>

        {isUpload ? (
          <UploadLayoutFields
            config={config}
            onChange={updateConfig}
            errors={errors}
            showErrors={showErrors}
            usedFolders={itemType.used_folders}
          />
        ) : (
          <Alert severity="warning">{FORM_WARNING}</Alert>
        )}

        {showErrorAlert && (
          <Alert severity="error" ref={alertRef} tabIndex={-1}>
            {serverError ?? "Fix the fields marked in red before you save."}
            {!serverError && errors.general.map((message) => <div key={message}>{message}</div>)}
          </Alert>
        )}
        <Stack direction="row" spacing={2} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
          {isUpload ? (
            <>
              <LoadingButton variant="contained" onClick={save} loading={isPending}>
                Save changes
              </LoadingButton>
              <Button variant="outlined" onClick={cancel} disabled={isPending}>
                Cancel
              </Button>
              <ItemTypePreviewButton name={itemType.name} config={config} />
            </>
          ) : (
            <Button variant="outlined" onClick={leave}>
              Back to item types
            </Button>
          )}
          {isUpload && itemType.upload_config && (
            <Box sx={{ ml: "auto" }}>
              <LockableButton
                variant="text"
                color="error"
                onClick={removeLayout}
                lockedReason={
                  hasDocuments ? "Documents were uploaded with this layout, so it can't be removed." : undefined
                }
              >
                Remove layout
              </LockableButton>
            </Box>
          )}
        </Stack>
      </Stack>
      {changingMethod && (
        <ChangeMethodDialog open itemType={itemType} onClose={() => setChangingMethod(false)} />
      )}
    </Box>
  );
};
