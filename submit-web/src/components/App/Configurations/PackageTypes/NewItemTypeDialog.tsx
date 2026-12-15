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
} from "@mui/material";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useCreateItemType } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType, ItemTypeMethod } from "@/models/PackageTypeAdmin";
import { getApiErrorMessage } from "@/utils/apiError";
import { defaultUploadConfig } from "./uploadConfigUtils";

type NewItemTypeDialogProps = Readonly<{
  open: boolean;
  /** Existing item types: their names are taken, and any of them can be copied. */
  itemTypes: AdminItemType[];
  onClose: () => void;
  onCreated: (itemType: AdminItemType) => void;
}>;

const METHOD_OPTIONS: { value: ItemTypeMethod; label: string }[] = [
  { value: "DOCUMENT_UPLOAD", label: "Document upload" },
  { value: "FORM_SUBMISSION", label: "Form submission" },
];

export const NewItemTypeDialog = ({
  open,
  itemTypes,
  onClose,
  onCreated,
}: NewItemTypeDialogProps) => {
  const [name, setName] = useState("");
  const [method, setMethod] = useState<ItemTypeMethod>("DOCUMENT_UPLOAD");
  const [copyFromId, setCopyFromId] = useState<number | "">("");
  const [showErrors, setShowErrors] = useState(false);
  const { mutate: createItemType, isPending } = useCreateItemType();

  const source = itemTypes.find((itemType) => itemType.id === copyFromId);
  const effectiveMethod = source ? source.submission_method : method;
  const trimmed = name.trim();
  const nameError = (() => {
    if (!trimmed) return "Name is required.";
    if (trimmed.length > 255) return "Use 255 characters or fewer.";
    if (itemTypes.some((existing) => existing.name.toLowerCase() === trimmed.toLowerCase())) {
      return "An item type with this name already exists.";
    }
    return undefined;
  })();

  const handleCreate = () => {
    if (nameError) {
      setShowErrors(true);
      return;
    }
    createItemType(
      {
        data: {
          name: trimmed,
          submission_method: effectiveMethod,
          ...(effectiveMethod === "DOCUMENT_UPLOAD"
            ? { upload_config: source?.upload_config ?? defaultUploadConfig(trimmed) }
            : {}),
        },
      },
      {
        onSuccess: (created: AdminItemType) => {
          notify.success("Item type created");
          setName("");
          setCopyFromId("");
          setShowErrors(false);
          onCreated(created);
        },
        onError: (error: unknown) =>
          notify.error(getApiErrorMessage(error, "Failed to create the item type")),
      },
    );
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="new-item-type-title">
      <DialogTitle id="new-item-type-title">New item type</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Alert severity="info">
            The item type is saved as soon as you create it. It is independent of the item type it was
            copied from: later changes to either one do not affect the other. A new document upload item
            type starts with a single main section, which you can change with "Configure upload".
          </Alert>
          <TextField
            label="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={showErrors && Boolean(nameError)}
            helperText={(showErrors && nameError) || "Shown to proponents as the section name."}
            autoFocus
            fullWidth
          />
          <TextField
            select
            label="Copy from"
            value={copyFromId}
            onChange={(event) => setCopyFromId(event.target.value === "" ? "" : Number(event.target.value))}
            helperText="Start from the submission method and upload configuration of an existing item type."
            slotProps={{ select: { displayEmpty: true } }}
            fullWidth
          >
            <MenuItem value="">None (start from scratch)</MenuItem>
            {itemTypes.map((itemType) => (
              <MenuItem key={itemType.id} value={itemType.id}>
                {itemType.name}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Submission method"
            value={effectiveMethod}
            disabled={Boolean(source)}
            onChange={(event) => setMethod(event.target.value as ItemTypeMethod)}
            helperText="Can be changed later only while no package contains the item type."
            fullWidth
          >
            {METHOD_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
          {effectiveMethod === "FORM_SUBMISSION" && (
            <Alert severity="warning">
              A form item type needs a form built into the application. Without one, the section opens an
              empty page for proponents.
            </Alert>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="outlined" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <LoadingButton variant="contained" onClick={handleCreate} loading={isPending}>
          Create item type
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
};
