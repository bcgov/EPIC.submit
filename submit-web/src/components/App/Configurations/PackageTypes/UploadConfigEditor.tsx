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
import { $generateHtmlFromNodes } from "@lexical/html";
import { EditorState, LexicalEditor as Editor } from "lexical";
import { BCDesignTokens } from "epic.theme";
import LexicalEditor from "@/components/Shared/LexicalEditor/LexicalEditor";
import { UploadIntro } from "@/components/App/DocumentUpload/UploadIntro";
import {
  introToEditorHtml,
  isBlankRichText,
} from "@/components/App/DocumentUpload/introHtml";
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
import { BuiltInLayoutDialog } from "./BuiltInLayoutDialog";
import {
  MAX_FILES_LIMIT,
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
  text !== undefined && formatFileTypes(parseFileTypes(text)) === formatFileTypes(types)
    ? text
    : formatFileTypes(types);

/** A section while it is edited, with an id that stays the same as its label and folder change. */
type EditorSection = UploadSection & { uid: number };
type EditorConfig = Omit<UploadConfig, "sections"> & { sections: EditorSection[] };

let lastUid = 0;
const withUid = (section: UploadSection): EditorSection => {
  lastUid += 1;
  return { ...section, uid: lastUid };
};

const initialConfig = (itemType: AdminItemType): EditorConfig => {
  const config = itemType.upload_config ?? defaultUploadConfig(itemType.name);
  return { ...config, sections: config.sections.map(withUid) };
};

export const UploadConfigEditor = (props: UploadConfigEditorProps) =>
  props.itemType.built_in_layout ? (
    <BuiltInLayoutDialog open={props.open} itemType={props.itemType} onClose={props.onClose} />
  ) : (
    <EditableUploadConfigEditor {...props} />
  );

const EditableUploadConfigEditor = ({
  open,
  itemType,
  onClose,
  onSaved,
}: UploadConfigEditorProps) => {
  const [config, setConfig] = useState<EditorConfig>(() => initialConfig(itemType));
  const [showErrors, setShowErrors] = useState(false);
  // Raw text of the file types fields, so separators can be typed before the next extension.
  const [typesText, setTypesText] = useState<Record<number, string>>({});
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

  const handleIntroChange = (_editorState: EditorState, editor: Editor) => {
    editor.read(() => {
      const html = $generateHtmlFromNodes(editor);
      setConfig((current) => ({ ...current, intro: isBlankRichText(html) ? undefined : html }));
    });
  };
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
      sections: [...current.sections, withUid(newSection(role))],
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
              No upload configuration is saved for this item type, so proponents see an Upload not configured message.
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

          <Box>
            <LexicalEditor
              label="Introduction"
              name="upload-config-intro"
              placeholder="Text shown above the section title. You can add links. Optional."
              defaultHtml={introToEditorHtml(itemType.upload_config?.intro)}
              onChange={handleIntroChange}
              errorMsg={showErrors ? errors.intro : undefined}
              height="140px"
            />
            <Typography variant="caption" sx={{ color: BCDesignTokens.typographyColorSecondary }}>
              Shown above the section title on the proponent and staff screens. Use the link button to add
              a hyperlink; links open in a new tab.
            </Typography>
          </Box>
          <TextField
            label="Section title"
            value={config.title ?? ""}
            onChange={(event) => setConfig({ ...config, title: event.target.value })}
            error={showErrors && Boolean(errors.title)}
            helperText={(showErrors && errors.title) || "Shown above the upload areas. Optional."}
            fullWidth
          />

          {config.sections.map((section, index) => {
            const folder = resolveFolder(section);
            const documentCount = usedFolderCounts.get(folder);
            const locked = documentCount !== undefined;
            const fieldErrors = (showErrors && errors.sections[index]) || {};
            return (
              <Box
                key={section.uid}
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
                      value={fileTypesText(typesText[section.uid], section.accepted_file_types)}
                      onChange={(event) => {
                        setTypesText((current) => ({ ...current, [section.uid]: event.target.value }));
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
                      label="Max files"
                      type="number"
                      value={section.max_files ?? ""}
                      onChange={(event) =>
                        updateSection(index, {
                          max_files: event.target.value === "" ? undefined : Number(event.target.value),
                        })
                      }
                      error={Boolean(fieldErrors.max_files)}
                      helperText={fieldErrors.max_files || `Up to ${MAX_FILES_LIMIT}. Blank means no limit.`}
                      slotProps={{ htmlInput: { min: 1, max: MAX_FILES_LIMIT, step: 1 } }}
                      sx={{ minWidth: 220 }}
                    />
                    <TextField
                      label="Message when over the limit"
                      value={section.max_files_message ?? ""}
                      onChange={(event) => updateSection(index, { max_files_message: event.target.value })}
                      error={Boolean(fieldErrors.max_files_message)}
                      helperText={fieldErrors.max_files_message || "Shown when more files are added. Optional."}
                      fullWidth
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
                    helperText={fieldErrors.description || "Helper text under the label. Line breaks are kept. Optional."}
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
            <UploadIntro intro={config.intro} />
            {config.title?.trim() && <Typography sx={{ fontWeight: 700 }}>{config.title}</Typography>}
            {config.sections.map((section) => (
              <Box key={section.uid} sx={{ mt: 1 }}>
                <Typography sx={{ fontWeight: 700 }}>{section.label || "…"}</Typography>
                {section.description?.trim() && (
                  <Typography variant="body2" sx={{ whiteSpace: "pre-line" }}>
                    {section.description}
                  </Typography>
                )}
                <Typography variant="caption">
                  Table: {section.table_header?.trim() || section.label || "…"} ·{" "}
                  {section.role === "main" ? "main document" : "supporting"} · folder {resolveFolder(section)}
                </Typography>
                <Typography variant="body2">
                  Accepted file types: {(section.accepted_file_types?.length ? section.accepted_file_types : DEFAULT_ACCEPTED_FILE_TYPES).join(", ")}. Max file size:{" "}
                  {section.max_file_size_mb ?? DEFAULT_MAX_FILE_SIZE_MB} MB.
                  {section.max_files ? ` Up to ${section.max_files} file${section.max_files === 1 ? "" : "s"}.` : ""}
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
              Remove configuration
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
