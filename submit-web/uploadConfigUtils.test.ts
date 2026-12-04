import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import { BCDesignTokens } from "epic.theme";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useUpdateItemType } from "@/hooks/api/usePackageTypeAdmin";
import {
  AdminItemType,
  UploadConfig,
  UploadSection,
  UploadSectionRole,
} from "@/models/PackageTypeAdmin";
import { getApiErrorMessage } from "@/utils/apiError";
import { DEFAULT_ACCEPTED_FILE_TYPES, DEFAULT_MAX_FILE_SIZE_MB } from "@/utils/constants";
import {
  MAX_FILE_SIZE_MB_LIMIT,
  MAX_SECTIONS,
  cleanUploadConfig,
  defaultUploadConfig,
  formatFileTypes,
  hasUploadConfigErrors,
  newSection,
  parseFileTypes,
  resolveFolder,
  validateUploadConfig,
} from "./uploadConfigUtils";

type UploadConfigEditorProps = Readonly<{
  open: boolean;
  itemType: AdminItemType;
  onClose: () => void;
  onSaved?: (itemType: AdminItemType) => void;
}>;

const ROLE_OPTIONS: { value: UploadSectionRole; label: string }[] = [
  { value: "main", label: "Main document (required)" },
  { value: "supporting", label: "Supporting documents" },
];

/** The raw text if it still matches the stored types, otherwise the formatted types. */
const fileTypesText = (text: string | undefined, types?: string[]): string =>
  text !== undefined && formatFileTypes(parseFileTypes(text).length ? parseFileTypes(text) : []) === formatFileTypes(types)
    ? text
    : formatFileTypes(types);

const initialConfig = (itemType: AdminItemType): UploadConfig =>
  itemType.upload_config
    ? { ...itemType.upload_config, sections: itemType.upload_config.sections.map((s) => ({ ...s })) }
    : defaultUploadConfig(itemType.name);

export const UploadConfigEditor = ({
  open,
  itemType,
  onClose,
  onSaved,
}: UploadConfigEditorProps) => {
  const [config, setConfig] = useState<UploadConfig>(() => initialConfig(itemType));
  const [showErrors, setShowErrors] = useState(false);
  // Raw text of the file types fields, so separators can be typed before the next extension.
  const [typesText, setTypesText] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      initialConfig(itemType).sections.map((section) => [
        section.key,
        formatFileTypes(section.accepted_file_types),
      ]),
    ),
  );
  const { mutate: updateItemType, isPending } = useUpdateItemType();

  const errors = useMemo(
    () => validateUploadConfig(config, itemType.used_folders),
    [config, itemType.used_folders],
  );
  const usedFolderCounts = useMemo(
    () => new Map(itemType.used_folders.map((used) => [used.folder, used.count])),
    [itemType.used_folders],
  );
  const hasDocuments = itemType.used_folders.length > 0;
  const sharedWith = itemType.package_types.map((item) => item.title || item.name);

  const updateSection = (index: number, changes: Partial<UploadSection>) =>
    setConfig((current) => ({
      ...current,
      sections: current.sections.map((section, position) =>
        position === index ? { ...section, ...changes } : section,
      ),
    }));

  const moveSection = (index: number, direction: -1 | 1) =>
    setConfig((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.sections.length) return current;
      const sections = [...current.sections];
      [sections[index], sections[target]] = [sections[target], sections[index]];
      return { ...current, sections };
    });

  const removeSection = (index: number) =>
    setConfig((current) => ({
      ...current,
      sections: current.sections.filter((_, position) => position !== index),
    }));

  const addSection = (role: UploadSectionRole) =>
    setConfig((current) => ({
      ...current,
      sections: [...current.sections, newSection(role, current.sections)],
    }));

  const save = (uploadConfig: UploadConfig | null) => {
    updateItemType(
      { itemTypeId: itemType.id, data: { upload_config: uploadConfig } },
      {
        onSuccess: (saved: AdminItemType) => {
          notify.success("Upload configuration saved");
          onSaved?.(saved);
          onClose();
        },
        onError: (error: unknown) =>
          notify.error(getApiErrorMessage(error, "Failed to save the upload configuration")),
      },
    );
  };

  const handleSave = () => {
    if (hasUploadConfigErrors(errors)) {
      setShowErrors(true);
      return;
    }
    save(cleanUploadConfig(config));
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" aria-labelledby="upload-config-title">
      <DialogTitle id="upload-config-title">Upload configuration: {itemType.name}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {sharedWith.length > 0 && (
            <Alert severity="info">
              Used by {sharedWith.join(", ")}. Changes apply to every package type that uses this item
              type.
            </Alert>
          )}
          {!itemType.upload_config && (
            <Alert severity="warning">
              No upload configuration is saved for this item type, so its built-in layout is used.
              Saving one stores the layout below.
            </Alert>
          )}
          {hasDocuments && (
            <Alert severity="info">
              Documents were already uploaded to {itemType.used_folders.map((used) => used.folder).join(", ")}.
              Those folders and their roles are locked.
            </Alert>
          )}
          {showErrors && errors.general.length > 0 && (
            <Alert severity="error">
              {errors.general.map((message) => (
                <div key={message}>{message}</div>
              ))}
            </Alert>
          )}

          <TextField
            label="Section title"
            value={config.title ?? ""}
            onChange={(event) => setConfig({ ...config, title: event.target.value })}
            error={showErrors && Boolean(errors.title)}
            helperText={(showErrors && errors.title) || "Shown above the upload areas. Optional."}
            fullWidth
          />
          <TextField
            label="Introduction"
            value={config.intro ?? ""}
            onChange={(event) => setConfig({ ...config, intro: event.target.value })}
            error={showErrors && Boolean(errors.intro)}
            helperText={(showErrors && errors.intro) || "Plain text shown before the sections. Optional."}
            multiline
            minRows={2}
            fullWidth
          />

          {config.sections.map((section, index) => {
            const folder = resolveFolder(section);
            const documentCount = usedFolderCounts.get(folder);
            const locked = documentCount !== undefined;
            const fieldErrors = (showErrors && errors.sections[index]) || {};
            return (
              <Box
                key={section.key}
                role="group"
                aria-label={`Section ${index + 1}`}
                sx={{
                  border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
                  borderRadius: "4px",
                  p: 2,
                }}
              >
                <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Typography variant="subtitle2">Section {index + 1}</Typography>
                    {locked && <Chip size="small" label={`${documentCount} document(s) uploaded`} />}
                  </Stack>
                  <Stack direction="row">
                    <IconButton
                      aria-label={`Move section ${index + 1} up`}
                      onClick={() => moveSection(index, -1)}
                      disabled={index === 0}
                    >
                      <ArrowUpwardIcon fontSize="small" />
                    </IconButton>
                    <IconButton
                      aria-label={`Move section ${index + 1} down`}
                      onClick={() => moveSection(index, 1)}
                      disabled={index === config.sections.length - 1}
                    >
                      <ArrowDownwardIcon fontSize="small" />
                    </IconButton>
                    <Tooltip title={locked ? "Documents were uploaded to this folder" : ""}>
                      <span>
                        <IconButton
                          aria-label={`Remove section ${index + 1}`}
                          onClick={() => removeSection(index)}
                          disabled={locked || config.sections.length === 1}
                        >
                          <DeleteOutlinedIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                  </Stack>
                </Stack>
                <Stack spacing={2}>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                    <TextField
                      select
                      label="Role"
                      value={section.role}
                      onChange={(event) =>
                        updateSection(index, { role: event.target.value as UploadSectionRole })
                      }
                      disabled={locked && Boolean(itemType.used_folders.find((used) => used.folder === folder)?.role)}
                      sx={{ minWidth: 260 }}
                    >
                      {ROLE_OPTIONS.map((option) => (
                        <MenuItem key={option.value} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      label="Label"
                      value={section.label}
                      onChange={(event) => updateSection(index, { label: event.target.value })}
                      error={Boolean(fieldErrors.label)}
                      helperText={fieldErrors.label || "Shown exactly as typed above the upload area."}
                      fullWidth
                    />
                  </Stack>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                    <TextField
                      label="Accepted file types"
                      value={fileTypesText(typesText[section.key], section.accepted_file_types)}
                      onChange={(event) => {
                        setTypesText((current) => ({ ...current, [section.key]: event.target.value }));
                        updateSection(index, { accepted_file_types: parseFileTypes(event.target.value) });
                      }}
                      error={Boolean(fieldErrors.accepted_file_types)}
                      helperText={
                        fieldErrors.accepted_file_types ||
                        `Extensions separated by commas, e.g. pdf. Blank uses the default (${DEFAULT_ACCEPTED_FILE_TYPES.join(", ")}).`
                      }
                      fullWidth
                    />
                    <TextField
                      label="Max file size (MB)"
                      type="number"
                      value={section.max_file_size_mb ?? ""}
                      onChange={(event) =>
                        updateSection(index, {
                          max_file_size_mb:
                            event.target.value === "" ? undefined : Number(event.target.value),
                        })
                      }
                      error={Boolean(fieldErrors.max_file_size_mb)}
                      helperText={
                        fieldErrors.max_file_size_mb ||
                        `Whole number up to ${MAX_FILE_SIZE_MB_LIMIT}. Blank uses ${DEFAULT_MAX_FILE_SIZE_MB} MB.`
                      }
                      slotProps={{ htmlInput: { min: 1, max: MAX_FILE_SIZE_MB_LIMIT, step: 1 } }}
                      sx={{ minWidth: 220 }}
                    />
                  </Stack>
                  <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                    <TextField
                      label="Table header"
                      value={section.table_header ?? ""}
                      onChange={(event) => updateSection(index, { table_header: event.target.value })}
                      error={Boolean(fieldErrors.table_header)}
                      helperText={fieldErrors.table_header || "Defaults to the label."}
                      fullWidth
                    />
                    <TextField
                      label="Folder"
                      value={section.folder ?? ""}
                      onChange={(event) => updateSection(index, { folder: event.target.value })}
                      error={Boolean(fieldErrors.folder)}
                      helperText={fieldErrors.folder || `Storage folder. Default: ${folder}`}
                      disabled={locked}
                      fullWidth
                    />
                  </Stack>
                  <TextField
                    label="Description"
                    value={section.description ?? ""}
                    onChange={(event) => updateSection(index, { description: event.target.value })}
                    error={Boolean(fieldErrors.description)}
                    helperText={fieldErrors.description || "Helper text under the label. Optional."}
                    multiline
                    minRows={2}
                    fullWidth
                  />
                </Stack>
              </Box>
            );
          })}

          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              onClick={() => addSection("supporting")}
              disabled={config.sections.length >= MAX_SECTIONS}
            >
              Add supporting section
            </Button>
            <Button
              variant="outlined"
              onClick={() => addSection("main")}
              disabled={config.sections.length >= MAX_SECTIONS}
            >
              Add main section
            </Button>
          </Stack>

          <Box
            data-testid="upload-config-preview"
            sx={{ backgroundColor: BCDesignTokens.surfaceColorBackgroundLightGray, p: 2, borderRadius: "4px" }}
          >
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Preview
            </Typography>
            {config.title?.trim() && <Typography sx={{ fontWeight: 700 }}>{config.title}</Typography>}
            {config.intro?.trim() && <Typography variant="body2">{config.intro}</Typography>}
            {config.sections.map((section) => (
              <Box key={section.key} sx={{ mt: 1 }}>
                <Typography sx={{ fontWeight: 700 }}>{section.label || "…"}</Typography>
                {section.description?.trim() && (
                  <Typography variant="body2">{section.description}</Typography>
                )}
                <Typography variant="caption">
                  Table: {section.table_header?.trim() || section.label || "…"} ·{" "}
                  {section.role === "main" ? "main document" : "supporting"} · folder {resolveFolder(section)}
                </Typography>
                <Typography variant="body2">
                  Accepted file types: {(section.accepted_file_types?.length ? section.accepted_file_types : DEFAULT_ACCEPTED_FILE_TYPES).join(", ")}. Max file size:{" "}
                  {section.max_file_size_mb ?? DEFAULT_MAX_FILE_SIZE_MB} MB.
                </Typography>
              </Box>
            ))}
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ justifyContent: "space-between", px: 3, py: 2 }}>
        <Tooltip
          title={hasDocuments ? "Documents were uploaded using this layout, so it cannot be removed." : ""}
        >
          <span>
            <Button
              color="error"
              onClick={() => save(null)}
              disabled={!itemType.upload_config || hasDocuments || isPending}
            >
              Use built-in layout
            </Button>
          </span>
        </Tooltip>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <LoadingButton variant="contained" onClick={handleSave} loading={isPending}>
            Save configuration
          </LoadingButton>
        </Stack>
      </DialogActions>
    </Dialog>
  );
};

describe("file rules", () => {
  it("parses free text into unique lowercase extensions without dots", () => {
    expect(parseFileTypes(".PDF, docx; pdf  xlsx")).toEqual(["pdf", "docx", "xlsx"]);
    expect(parseFileTypes("  ")).toEqual([]);
    expect(formatFileTypes(["pdf", "docx"])).toBe("pdf, docx");
    expect(formatFileTypes(undefined)).toBe("");
  });

  it("accepts valid file types and size", () => {
    const errors = validateUploadConfig({
      sections: [main({ accepted_file_types: ["pdf"], max_file_size_mb: 500 })],
    });

    expect(hasUploadConfigErrors(errors)).toBe(false);
  });

  it("rejects invalid extensions", () => {
    const errors = validateUploadConfig({ sections: [main({ accepted_file_types: ["p@f"] })] });

    expect(errors.sections[0].accepted_file_types).toMatch(/letters and digits/);
  });

  it("rejects more than 20 file types", () => {
    const types = Array.from({ length: 21 }, (_, index) => `t${index}`);
    const errors = validateUploadConfig({ sections: [main({ accepted_file_types: types })] });

    expect(errors.sections[0].accepted_file_types).toMatch(/at most 20/);
  });

  it.each([0, 501, 1.5, -3])("rejects a max file size of %s", (size) => {
    const errors = validateUploadConfig({ sections: [main({ max_file_size_mb: size })] });

    expect(errors.sections[0].max_file_size_mb).toMatch(/whole number/);
  });

  it("keeps the file rules when cleaning and drops them when empty", () => {
    const cleaned = cleanUploadConfig({
      sections: [
        main({ accepted_file_types: ["pdf"], max_file_size_mb: 500 }),
        supporting({ accepted_file_types: [], max_file_size_mb: undefined }),
      ],
    });

    expect(cleaned.sections[0]).toMatchObject({ accepted_file_types: ["pdf"], max_file_size_mb: 500 });
    expect(cleaned.sections[1]).not.toHaveProperty("accepted_file_types");
    expect(cleaned.sections[1]).not.toHaveProperty("max_file_size_mb");
  });
});