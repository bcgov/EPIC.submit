import { ChangeEvent, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { StatusChip, StatusChipTheme } from "@/components/Shared/StatusChip";
import { useImportPackageType } from "@/hooks/api/usePackageTypeAdmin";
import {
  ImportItemTypeAction,
  PackageTypeExport,
  PackageTypeImportResult,
} from "@/models/PackageTypeAdmin";
import { getApiErrorMessage } from "@/utils/apiError";
import { usePackageTypeNoticeStore } from "./packageTypeNoticeStore";
import { describePhaseRange, parseExport } from "./packageTypeTransferUtils";

type ImportPackageTypeDialogProps = Readonly<{
  open: boolean;
  onClose: () => void;
  onImported: (result: PackageTypeImportResult) => void;
}>;

const ACTION_TEXT: Record<PackageTypeImportResult["action"], string> = {
  created: "A new package type will be created.",
  updated: "The existing package type with this system name and phase range will be updated.",
  unchanged: "The package type already matches this file. Nothing will change.",
};

const ITEM_ACTION_LABEL: Record<ImportItemTypeAction, string> = {
  created: "New item type",
  unchanged: "Unchanged",
  layout_updated: "Upload layout updated",
  layout_kept: "Built-in layout kept",
  method_changed: "Submission method changed",
};

const ITEM_ACTION_THEME: Record<ImportItemTypeAction, StatusChipTheme> = {
  created: "info",
  unchanged: "neutral",
  layout_updated: "warning",
  layout_kept: "neutral",
  method_changed: "warning",
};

/** Item types whose shared layout or method this import changes, which affects other package types too. */
const sharedChangeNames = (preview: PackageTypeImportResult) =>
  preview.item_types
    .filter((item) => item.action === "layout_updated" || item.action === "method_changed")
    .map((item) => item.name);

const sharedChangeMessage = (names: string[]) =>
  names.length === 1
    ? `This import changes the upload layout or method of 1 item type: ${names[0]}. Any other package type in this environment that uses it changes too. This can't be undone.`
    : `This import changes the upload layout or method of ${names.length} item types: ${names.join(", ")}. Any other package type in this environment that uses them changes too. This can't be undone.`;

const readText = (file: File): Promise<string> =>
  typeof file.text === "function"
    ? file.text()
    : new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
      });

/** Checks an export file with a dry run, shows what would change, then imports it. */
export const ImportPackageTypeDialog = ({ open, onClose, onImported }: ImportPackageTypeDialogProps) => {
  const [fileName, setFileName] = useState("");
  const [payload, setPayload] = useState<PackageTypeExport | null>(null);
  const [preview, setPreview] = useState<PackageTypeImportResult | null>(null);
  const [error, setError] = useState("");
  const { mutate: runImport, isPending } = useImportPackageType();
  const setNotice = usePackageTypeNoticeStore((state) => state.setNotice);

  const reset = () => {
    setFileName("");
    setPayload(null);
    setPreview(null);
    setError("");
  };

  const close = () => {
    reset();
    onClose();
  };

  const check = (file: PackageTypeExport) =>
    runImport(
      { data: file, dryRun: true },
      {
        onSuccess: (result: PackageTypeImportResult) => setPreview(result),
        onError: (failure: unknown) =>
          setError(getApiErrorMessage(failure, "The file could not be checked against this environment.")),
      },
    );

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    reset();
    setFileName(file.name);
    const parsed = parseExport(await readText(file));
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setPayload(parsed.file);
    check(parsed.file);
  };

  const apply = () => {
    if (!payload) return;
    runImport(
      { data: payload, dryRun: false },
      {
        onSuccess: (result: PackageTypeImportResult) => {
          const heading = `Package type ${result.action === "created" ? "created" : "imported"}.`;
          if (result.warnings.length) {
            // The edit page opens next and shows the warnings until they are closed.
            setNotice({ heading, warnings: result.warnings });
          } else {
            notify.success(heading);
          }
          reset();
          onImported(result);
        },
        onError: (failure: unknown) => setError(getApiErrorMessage(failure, "The import failed.")),
      },
    );
  };

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm" aria-labelledby="import-package-type-title">
      <DialogTitle id="import-package-type-title">Import package type</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2">
            Choose a file exported from another environment. Phases and item types are matched by name, and
            the file is checked before anything is saved.
          </Typography>
          <Box>
            <Button variant="outlined" component="label" disabled={isPending}>
              Choose file
              <input
                hidden
                type="file"
                accept="application/json,.json"
                aria-label="Export file"
                onChange={handleFile}
              />
            </Button>
            {fileName && (
              <Typography variant="body2" component="span" sx={{ ml: 1 }}>
                {fileName}
              </Typography>
            )}
          </Box>

          {error && <Alert severity="error">{error}</Alert>}

          {preview && (
            <Stack spacing={1} data-testid="import-preview">
              <Typography sx={{ fontWeight: BCDesignTokens.typographyFontWeightsBold }}>
                {preview.package_type.title} (system name: {preview.package_type.name})
              </Typography>
              <Typography variant="body2">{describePhaseRange(preview.package_type.phase_range)}</Typography>
              <Alert severity={preview.action === "unchanged" ? "success" : "info"}>
                {ACTION_TEXT[preview.action]}
              </Alert>
              {preview.changes.length > 0 && (
                <Box component="ul" sx={{ m: 0, pl: 3 }}>
                  {preview.changes.map((change) => (
                    <li key={change}>
                      <Typography variant="body2">{change}</Typography>
                    </li>
                  ))}
                </Box>
              )}
              <Typography variant="subtitle2">Item types</Typography>
              {preview.item_types.map((item) => (
                <Stack key={item.name} direction="row" spacing={1} sx={{ alignItems: "center" }}>
                  <Typography variant="body2">{item.name}</Typography>
                  <StatusChip label={ITEM_ACTION_LABEL[item.action]} theme={ITEM_ACTION_THEME[item.action]} />
                </Stack>
              ))}
              {preview.warnings.length > 0 && (
                <Alert severity="warning">
                  {preview.warnings.map((warning) => (
                    <div key={warning}>{warning}</div>
                  ))}
                </Alert>
              )}
              {sharedChangeNames(preview).length > 0 && (
                <Alert severity="warning">{sharedChangeMessage(sharedChangeNames(preview))}</Alert>
              )}
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="outlined" onClick={close} disabled={isPending}>
          Cancel
        </Button>
        <LoadingButton
          variant="contained"
          onClick={apply}
          loading={isPending && Boolean(preview)}
          disabled={!preview || preview.action === "unchanged" || Boolean(error) || isPending}
        >
          Import
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
};
