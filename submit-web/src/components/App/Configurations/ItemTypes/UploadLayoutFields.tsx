import { Dispatch, SetStateAction, useMemo, useState } from "react";
import { Box, Button, IconButton, MenuItem, Stack, TextField, Typography } from "@mui/material";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import { $generateHtmlFromNodes } from "@lexical/html";
import { EditorState, LexicalEditor as Editor } from "lexical";
import { BCDesignTokens } from "epic.theme";
import { UploadIntro } from "@/components/App/DocumentUpload/UploadIntro";
import { introToEditorHtml, isBlankRichText } from "@/components/App/DocumentUpload/introHtml";
import LexicalEditor from "@/components/Shared/LexicalEditor/LexicalEditor";
import { StatusChip } from "@/components/Shared/StatusChip";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { UploadSection, UploadSectionRole, UsedFolder } from "@/models/PackageTypeAdmin";
import { DEFAULT_ACCEPTED_FILE_TYPES, DEFAULT_MAX_FILE_SIZE_MB } from "@/utils/constants";
import { ConfigField, ConfigFieldControlProps } from "../ConfigField";
import {
  MAX_FILES_LIMIT,
  MAX_FILE_SIZE_MB_LIMIT,
  MAX_SECTIONS,
  UploadConfigErrors,
  newSection,
  defaultTableHeader,
  parseFileTypes,
  resolveFolder,
  slugify,
} from "../PackageTypes/uploadConfigUtils";
import { EditorConfig, ROLE_OPTIONS, fileTypesText, plural, withUid } from "./itemTypeFormUtils";

// 36px between fields; no BC Design token has this value.
const FIELD_SPACING = 4.5;

type UploadLayoutFieldsProps = Readonly<{
  config: EditorConfig;
  onChange: Dispatch<SetStateAction<EditorConfig>>;
  errors: UploadConfigErrors;
  /** True after a save attempt, so field errors show. */
  showErrors: boolean;
  /** Folders that already hold documents: their sections cannot be removed and their role and folder are locked. */
  usedFolders?: UsedFolder[];
}>;

const describedInput = ({ describedBy }: ConfigFieldControlProps) => ({
  htmlInput: { "aria-describedby": describedBy || undefined },
});

/** The upload layout of a document upload item type: introduction, title, sections and a preview. */
export const UploadLayoutFields = ({
  config,
  onChange,
  errors,
  showErrors,
  usedFolders = [],
}: UploadLayoutFieldsProps) => {
  // Raw text of the file types fields, so separators can be typed before the next extension.
  const [typesText, setTypesText] = useState<Record<number, string>>({});
  // The editor reads its starting HTML once, on mount.
  const [introHtml] = useState(() => introToEditorHtml(config.intro));
  const usedFolderCounts = useMemo(
    () => new Map(usedFolders.map((used) => [used.folder, used.count])),
    [usedFolders],
  );

  const handleIntroChange = (_editorState: EditorState, editor: Editor) => {
    editor.read(() => {
      const html = $generateHtmlFromNodes(editor);
      onChange((current) => ({ ...current, intro: isBlankRichText(html) ? undefined : html }));
    });
  };
  const updateSection = (index: number, changes: Partial<UploadSection>) =>
    onChange((current) => ({
      ...current,
      sections: current.sections.map((section, position) =>
        position === index ? { ...section, ...changes } : section,
      ),
    }));
  const moveSection = (index: number, direction: -1 | 1) =>
    onChange((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.sections.length) return current;
      const sections = [...current.sections];
      [sections[index], sections[target]] = [sections[target], sections[index]];
      return { ...current, sections };
    });
  const removeSection = (index: number) =>
    onChange((current) => ({
      ...current,
      sections: current.sections.filter((_, position) => position !== index),
    }));
  const addSection = (role: UploadSectionRole) =>
    onChange((current) => ({
      ...current,
      sections: [...current.sections, withUid(newSection(role))],
    }));

  const shown = (message?: string) => (showErrors ? message : undefined);

  return (
    <Box>
      <BarBlueTitle title="Upload layout" />
      <Stack spacing={FIELD_SPACING} sx={{ mt: 3 }}>
        <ConfigField
          name="intro"
          label="Introduction"
          optional
          fullWidth
          error={shown(errors.intro)}
          helperText="Shown above the section title on the screens of proponents, holders and EAO staff. Use the link button to add a link. Links open in a new tab."
        >
          {({ labelId, describedBy }) => (
            // The shared editor takes no id or aria props, so the group carries the label.
            <Box role="group" aria-labelledby={labelId} aria-describedby={describedBy || undefined}>
              <LexicalEditor
                name="upload-config-intro"
                placeholder="Text shown above the section title. You can add links."
                defaultHtml={introHtml}
                onChange={handleIntroChange}
                errorMsg={shown(errors.intro)}
                height="140px"
              />
            </Box>
          )}
        </ConfigField>
        <ConfigField
          name="title"
          label="Section title"
          optional
          error={shown(errors.title)}
          helperText={`Shown above the upload areas. Leave blank to show "Document(s) Upload".`}
        >
          {(field) => (
            <TextField
              id={field.id}
              value={config.title ?? ""}
              onChange={(event) => onChange((current) => ({ ...current, title: event.target.value }))}
              error={Boolean(shown(errors.title))}
              slotProps={describedInput(field)}
              fullWidth
            />
          )}
        </ConfigField>

        {config.sections.map((section, index) => {
          const folder = resolveFolder(section);
          const documentCount = usedFolderCounts.get(folder);
          const locked = documentCount !== undefined;
          const fieldErrors = (showErrors && errors.sections[index]) || {};
          const number = index + 1;
          return (
            <Box
              key={section.uid}
              role="group"
              aria-label={`Section ${number}`}
              sx={{
                border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
                borderRadius: BCDesignTokens.layoutBorderRadiusMedium,
                p: 2,
              }}
            >
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start", mb: 2 }}>
                <Box>
                  <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Typography sx={{ fontWeight: BCDesignTokens.typographyFontWeightsBold }}>
                      Section {number}
                    </Typography>
                    {locked && (
                      <StatusChip label={`${plural(documentCount, "document")} uploaded`} theme="neutral" />
                    )}
                  </Stack>
                  {locked && (
                    <Typography variant="body2" sx={{ color: BCDesignTokens.typographyColorSecondary }}>
                      Documents are uploaded here, so this section can&apos;t be removed and its role and
                      folder are locked.
                    </Typography>
                  )}
                </Box>
                <Stack direction="row">
                  <IconButton
                    aria-label={`Move section ${number} up`}
                    onClick={() => moveSection(index, -1)}
                    disabled={index === 0}
                  >
                    <ArrowUpwardIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label={`Move section ${number} down`}
                    onClick={() => moveSection(index, 1)}
                    disabled={index === config.sections.length - 1}
                  >
                    <ArrowDownwardIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    aria-label={`Remove section ${number}`}
                    onClick={() => removeSection(index)}
                    disabled={locked || config.sections.length === 1}
                  >
                    <DeleteOutlinedIcon fontSize="small" />
                  </IconButton>
                </Stack>
              </Stack>
              <Stack spacing={FIELD_SPACING}>
                <ConfigField name={`sections.${index}.role`} label="Role">
                  {({ labelId, describedBy }) => (
                    <TextField
                      select
                      value={section.role}
                      onChange={(event) =>
                        updateSection(index, { role: event.target.value as UploadSectionRole })
                      }
                      disabled={locked}
                      slotProps={{
                        select: {
                          labelId,
                          SelectDisplayProps: { "aria-describedby": describedBy || undefined },
                        },
                      }}
                      fullWidth
                    >
                      {ROLE_OPTIONS.map((option) => (
                        <MenuItem key={option.value} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                </ConfigField>
                <ConfigField
                  name={`sections.${index}.label`}
                  label="Label"
                  error={fieldErrors.label}
                  helperText="Shown exactly as typed above the upload area."
                >
                  {(field) => (
                    <TextField
                      id={field.id}
                      value={section.label}
                      onChange={(event) => updateSection(index, { label: event.target.value })}
                      error={Boolean(fieldErrors.label)}
                      slotProps={describedInput(field)}
                      fullWidth
                    />
                  )}
                </ConfigField>
                <ConfigField
                  name={`sections.${index}.description`}
                  label="Description"
                  optional
                  fullWidth
                  error={fieldErrors.description}
                  helperText="Shown under the label. Line breaks are kept."
                >
                  {(field) => (
                    <TextField
                      id={field.id}
                      value={section.description ?? ""}
                      onChange={(event) => updateSection(index, { description: event.target.value })}
                      error={Boolean(fieldErrors.description)}
                      slotProps={describedInput(field)}
                      multiline
                      minRows={2}
                      fullWidth
                    />
                  )}
                </ConfigField>
                <ConfigField
                  name={`sections.${index}.accepted_file_types`}
                  label="Accepted file types"
                  optional
                  error={fieldErrors.accepted_file_types}
                  helperText="Separate with commas, for example: pdf, docx. Leave blank to accept pdf, doc, docx, xls and xlsx."
                >
                  {(field) => (
                    <TextField
                      id={field.id}
                      value={fileTypesText(typesText[section.uid], section.accepted_file_types)}
                      onChange={(event) => {
                        const text = event.target.value;
                        setTypesText((current) => ({ ...current, [section.uid]: text }));
                        updateSection(index, { accepted_file_types: parseFileTypes(text) });
                      }}
                      error={Boolean(fieldErrors.accepted_file_types)}
                      slotProps={describedInput(field)}
                      fullWidth
                    />
                  )}
                </ConfigField>
                <ConfigField
                  name={`sections.${index}.max_file_size_mb`}
                  label="Max file size (MB)"
                  optional
                  error={fieldErrors.max_file_size_mb}
                  helperText="A whole number up to 500. Leave blank for 500 MB."
                >
                  {(field) => (
                    <TextField
                      id={field.id}
                      type="number"
                      value={section.max_file_size_mb ?? ""}
                      onChange={(event) =>
                        updateSection(index, {
                          max_file_size_mb: event.target.value === "" ? undefined : Number(event.target.value),
                        })
                      }
                      error={Boolean(fieldErrors.max_file_size_mb)}
                      slotProps={{
                        htmlInput: {
                          min: 1,
                          max: MAX_FILE_SIZE_MB_LIMIT,
                          step: 1,
                          "aria-describedby": field.describedBy || undefined,
                        },
                      }}
                      fullWidth
                    />
                  )}
                </ConfigField>
                <ConfigField
                  name={`sections.${index}.max_files`}
                  label="Max files"
                  optional
                  error={fieldErrors.max_files}
                  helperText="Up to 20. Use 1 for a single file. Leave blank for no limit."
                >
                  {(field) => (
                    <TextField
                      id={field.id}
                      type="number"
                      value={section.max_files ?? ""}
                      onChange={(event) =>
                        updateSection(index, {
                          max_files: event.target.value === "" ? undefined : Number(event.target.value),
                        })
                      }
                      error={Boolean(fieldErrors.max_files)}
                      slotProps={{
                        htmlInput: {
                          min: 1,
                          max: MAX_FILES_LIMIT,
                          step: 1,
                          "aria-describedby": field.describedBy || undefined,
                        },
                      }}
                      fullWidth
                    />
                  )}
                </ConfigField>
                <ConfigField
                  name={`sections.${index}.max_files_message`}
                  label="Message when over the limit"
                  optional
                  error={fieldErrors.max_files_message}
                  helperText="Shown when someone adds more files than the limit."
                >
                  {(field) => (
                    <TextField
                      id={field.id}
                      value={section.max_files_message ?? ""}
                      onChange={(event) => updateSection(index, { max_files_message: event.target.value })}
                      error={Boolean(fieldErrors.max_files_message)}
                      slotProps={describedInput(field)}
                      fullWidth
                    />
                  )}
                </ConfigField>
                <ConfigField
                  name={`sections.${index}.table_header`}
                  label="Table header"
                  optional
                  error={fieldErrors.table_header}
                  helperText="Column heading in the uploaded files table. Leave blank to use the label, minus a leading word Upload."
                >
                  {(field) => (
                    <TextField
                      id={field.id}
                      value={section.table_header ?? ""}
                      onChange={(event) => updateSection(index, { table_header: event.target.value })}
                      error={Boolean(fieldErrors.table_header)}
                      slotProps={describedInput(field)}
                      fullWidth
                    />
                  )}
                </ConfigField>
                <ConfigField
                  name={`sections.${index}.folder`}
                  label="Folder"
                  optional
                  error={fieldErrors.folder}
                  helperText={`Where the files are stored. Can't be changed once documents are uploaded. Leave blank for ${slugify(section.label)}.`}
                >
                  {(field) => (
                    <TextField
                      id={field.id}
                      value={section.folder ?? ""}
                      onChange={(event) => updateSection(index, { folder: event.target.value })}
                      error={Boolean(fieldErrors.folder)}
                      disabled={locked}
                      slotProps={describedInput(field)}
                      fullWidth
                    />
                  )}
                </ConfigField>
              </Stack>
            </Box>
          );
        })}

        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            onClick={() => addSection("main")}
            disabled={config.sections.length >= MAX_SECTIONS}
          >
            Add main section
          </Button>
          <Button
            variant="outlined"
            onClick={() => addSection("supporting")}
            disabled={config.sections.length >= MAX_SECTIONS}
          >
            Add supporting section
          </Button>
        </Stack>

        <Box
          data-testid="upload-config-preview"
          sx={{
            backgroundColor: BCDesignTokens.surfaceColorBackgroundLightGray,
            p: 2,
            borderRadius: BCDesignTokens.layoutBorderRadiusMedium,
          }}
        >
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Preview
          </Typography>
          <UploadIntro intro={config.intro} />
          {config.title?.trim() && (
            <Typography sx={{ fontWeight: BCDesignTokens.typographyFontWeightsBold }}>{config.title}</Typography>
          )}
          {config.sections.map((section) => (
            <Box key={section.uid} sx={{ mt: 1 }}>
              <Typography sx={{ fontWeight: BCDesignTokens.typographyFontWeightsBold }}>
                {section.label || "…"}
              </Typography>
              {section.description?.trim() && (
                <Typography variant="body2" sx={{ whiteSpace: "pre-line" }}>
                  {section.description}
                </Typography>
              )}
              <Typography variant="caption">
                Table: {section.table_header?.trim() || defaultTableHeader(section.label) || "…"} ·{" "}
                {section.role === "main" ? "main document" : "supporting"} · folder {resolveFolder(section)}
              </Typography>
              <Typography variant="body2">
                Accepted file types:{" "}
                {(section.accepted_file_types?.length ? section.accepted_file_types : DEFAULT_ACCEPTED_FILE_TYPES).join(", ")}.
                Max file size: {section.max_file_size_mb ?? DEFAULT_MAX_FILE_SIZE_MB} MB.
                {section.max_files ? ` Up to ${plural(section.max_files, "file")}.` : ""}
              </Typography>
            </Box>
          ))}
        </Box>
      </Stack>
    </Box>
  );
};
