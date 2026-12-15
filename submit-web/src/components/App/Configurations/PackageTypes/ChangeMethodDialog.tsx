import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useUpdateItemType } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType, ItemTypeMethod } from "@/models/PackageTypeAdmin";
import { getApiErrorMessage } from "@/utils/apiError";
import { ConfigField } from "../ConfigField";
import { defaultUploadConfig } from "./uploadConfigUtils";

type ChangeMethodDialogProps = Readonly<{
  open: boolean;
  itemType: AdminItemType;
  onClose: () => void;
  /** Called after the change is saved; the item type queries refetch on their own. */
  onSaved?: (itemType: AdminItemType) => void;
}>;

const METHOD_LABEL: Record<ItemTypeMethod, string> = {
  DOCUMENT_UPLOAD: "Document upload",
  FORM_SUBMISSION: "Form",
};

const OTHER_METHOD: Record<ItemTypeMethod, ItemTypeMethod> = {
  DOCUMENT_UPLOAD: "FORM_SUBMISSION",
  FORM_SUBMISSION: "DOCUMENT_UPLOAD",
};

/** Switch the submission method of an item type that no package contains yet. */
export const ChangeMethodDialog = ({ open, itemType, onClose, onSaved }: ChangeMethodDialogProps) => {
  const [method, setMethod] = useState<ItemTypeMethod>(OTHER_METHOD[itemType.submission_method]);
  const [error, setError] = useState<string | null>(null);
  const { mutate: updateItemType, isPending } = useUpdateItemType();
  const unchanged = method === itemType.submission_method;
  const sharedWith = itemType.package_types.map((usage) => usage.title || usage.name);

  const save = () => {
    setError(null);
    updateItemType(
      {
        itemTypeId: itemType.id,
        data:
          method === "DOCUMENT_UPLOAD"
            ? { submission_method: method, upload_config: defaultUploadConfig(itemType.name) }
            : { submission_method: method },
      },
      {
        onSuccess: (saved: AdminItemType) => {
          notify.success(`Submission method changed to ${METHOD_LABEL[method].toLowerCase()}`);
          onSaved?.(saved);
          onClose();
        },
        onError: (failure: unknown) =>
          setError(getApiErrorMessage(failure, "Failed to change the submission method")),
      },
    );
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="change-method-title">
      <DialogTitle id="change-method-title">Submission method: {itemType.name}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2">
            Current method: <strong>{METHOD_LABEL[itemType.submission_method]}</strong>. It can be changed
            because no package contains this item type yet.
          </Typography>
          {sharedWith.length > 0 && (
            <Alert severity="info">
              Used by {sharedWith.join(", ")}. The change applies to every package type that uses this item type.
            </Alert>
          )}
          <ConfigField name="submission_method" label="New submission method">
            {({ labelId, describedBy }) => (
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
            )}
          </ConfigField>
          {!unchanged && method === "FORM_SUBMISSION" && (
            <Alert severity="warning">
              The upload layout of this item type is removed. A form item type needs a form built into the
              application. Without one, the section opens an empty page for proponents and holders.
            </Alert>
          )}
          {!unchanged && method === "DOCUMENT_UPLOAD" && (
            <Alert severity="info">
              The item type starts with one main upload section. Change it on this page after you save.
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="outlined" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <LoadingButton variant="contained" onClick={save} loading={isPending} disabled={unchanged}>
          Change method
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
};
