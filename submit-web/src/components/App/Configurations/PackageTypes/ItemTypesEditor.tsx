import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import { Controller, useFieldArray, useFormContext } from "react-hook-form";
import { BCDesignTokens } from "epic.theme";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { ChangeMethodDialog } from "./ChangeMethodDialog";
import { NewItemTypeDialog } from "./NewItemTypeDialog";
import { PackageTypeFormValues } from "./packageTypeFormUtils";
import { UploadConfigEditor } from "./UploadConfigEditor";

type ItemTypesEditorProps = Readonly<{
  /** Every item type that can be added, including ones created on this screen. */
  catalog: AdminItemType[];
  /** Item types that existing packages already contain; they cannot be removed. */
  inUseIds: ReadonlySet<number>;
  /** Item types coded in the application (Management Plan, IEM): only their order can change. */
  fixed?: boolean;
  error?: string;
  onItemTypeCreated: (itemType: AdminItemType) => void;
  onItemTypeUpdated: (itemType: AdminItemType) => void;
}>;

const METHOD_LABEL: Record<AdminItemType["submission_method"], string> = {
  DOCUMENT_UPLOAD: "Document upload",
  FORM_SUBMISSION: "Form",
};

/** Why the submission method cannot change, or undefined when it can. */
const methodLockReason = (itemType: AdminItemType, inUse: boolean): string | undefined => {
  if (itemType.built_in_layout) return "The submission method of this item type is coded in the application.";
  const count = itemType.item_count ?? 0;
  if (count > 0) return `${count} package(s) already contain this item type.`;
  if (inUse) return "Packages already contain this item type.";
  return undefined;
};

export const ItemTypesEditor = ({
  catalog,
  inUseIds,
  fixed = false,
  error,
  onItemTypeCreated,
  onItemTypeUpdated,
}: ItemTypesEditorProps) => {
  const { control } = useFormContext<PackageTypeFormValues>();
  const { fields, append, remove, move } = useFieldArray({ control, name: "item_types" });
  const [creating, setCreating] = useState(false);
  const [configuring, setConfiguring] = useState<AdminItemType | null>(null);
  const [changingMethod, setChangingMethod] = useState<AdminItemType | null>(null);

  const catalogById = useMemo(
    () => new Map(catalog.map((itemType) => [itemType.id, itemType])),
    [catalog],
  );
  const selectedIds = new Set(fields.map((field) => field.item_type_id));
  const available = catalog.filter((itemType) => !selectedIds.has(itemType.id));

  return (
    <Box>
      <Typography variant="h6" sx={{ mb: 0.5 }}>
        Item types
      </Typography>
      <Typography variant="body2" sx={{ mb: 2, color: BCDesignTokens.typographyColorPlaceholder }}>
        The sections of the package, in the order proponents see them.
      </Typography>
      {fixed && (
        <Alert severity="info" sx={{ mb: 2 }}>
          The submission flow of this package type is coded in the application, so its item types cannot be
          added, removed or made optional. You can still change their order.
        </Alert>
      )}

      {error && (
        <Typography role="alert" variant="body2" sx={{ mb: 1, color: BCDesignTokens.typographyColorDanger }}>
          {error}
        </Typography>
      )}

      <Stack spacing={1} sx={{ mb: 2 }}>
        {fields.map((field, index) => {
          const itemType = catalogById.get(field.item_type_id);
          const name = itemType?.name ?? `Item type ${field.item_type_id}`;
          const inUse = inUseIds.has(field.item_type_id);
          return (
            <Box
              key={field.item_type_id}
              role="group"
              aria-label={name}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1,
                flexWrap: "wrap",
                border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
                borderRadius: "4px",
                p: 1,
                pl: 2,
              }}
            >
              <Typography sx={{ fontWeight: 700, flex: 1, minWidth: 200 }}>{name}</Typography>
              {itemType && (
                <Chip size="small" variant="outlined" label={METHOD_LABEL[itemType.submission_method]} />
              )}
              {itemType?.built_in_layout && <Chip size="small" label="Built-in layout" />}
              <Controller
                control={control}
                name={`item_types.${index}.is_required`}
                render={({ field: { value, onChange } }) => (
                  <FormControlLabel
                    label="Required"
                    control={
                      <Switch
                        checked={Boolean(value)}
                        onChange={(event) => onChange(event.target.checked)}
                        disabled={fixed}
                      />
                    }
                  />
                )}
              />
              {itemType && (
                <Tooltip title={methodLockReason(itemType, inUse) ?? ""}>
                  <span>
                    <Button
                      size="small"
                      aria-label={`Change submission method of ${name}`}
                      onClick={() => setChangingMethod(itemType)}
                      disabled={Boolean(methodLockReason(itemType, inUse))}
                    >
                      Change method
                    </Button>
                  </span>
                </Tooltip>
              )}
              {itemType?.submission_method === "DOCUMENT_UPLOAD" && (
                <Button size="small" variant="outlined" onClick={() => setConfiguring(itemType)}>
                  {itemType.built_in_layout ? "View upload layout" : "Configure upload"}
                </Button>
              )}
              <IconButton
                aria-label={`Move ${name} up`}
                onClick={() => move(index, index - 1)}
                disabled={index === 0}
              >
                <ArrowUpwardIcon fontSize="small" />
              </IconButton>
              <IconButton
                aria-label={`Move ${name} down`}
                onClick={() => move(index, index + 1)}
                disabled={index === fields.length - 1}
              >
                <ArrowDownwardIcon fontSize="small" />
              </IconButton>
              <Tooltip
                title={
                  fixed
                    ? "The item types of this package type are fixed"
                    : inUse
                      ? "Existing packages already contain this item type"
                      : ""
                }
              >
                <span>
                  <IconButton aria-label={`Remove ${name}`} onClick={() => remove(index)} disabled={inUse || fixed}>
                    <DeleteOutlinedIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            </Box>
          );
        })}
        {fields.length === 0 && (
          <Typography variant="body2" sx={{ fontStyle: "italic" }}>
            No item types yet.
          </Typography>
        )}
      </Stack>

      <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ alignItems: { md: "center" } }}>
        <TextField
          select
          size="small"
          label="Add an existing item type"
          value=""
          onChange={(event) =>
            append({ item_type_id: Number(event.target.value), is_required: true })
          }
          disabled={available.length === 0 || fixed}
          sx={{ minWidth: 320 }}
        >
          {available.map((itemType) => (
            <MenuItem key={itemType.id} value={itemType.id}>
              {itemType.name} ({METHOD_LABEL[itemType.submission_method]})
            </MenuItem>
          ))}
        </TextField>
        <Button variant="outlined" onClick={() => setCreating(true)} disabled={fixed}>
          New item type
        </Button>
      </Stack>

      <NewItemTypeDialog
        open={creating}
        existingNames={catalog.map((itemType) => itemType.name)}
        onClose={() => setCreating(false)}
        onCreated={(created) => {
          onItemTypeCreated(created);
          append({ item_type_id: created.id, is_required: true });
          setCreating(false);
        }}
      />
      {changingMethod && (
        <ChangeMethodDialog
          open
          itemType={changingMethod}
          onClose={() => setChangingMethod(null)}
          onSaved={onItemTypeUpdated}
        />
      )}
      {configuring && (
        <UploadConfigEditor
          open
          itemType={configuring}
          onClose={() => setConfiguring(null)}
          onSaved={onItemTypeUpdated}
        />
      )}
    </Box>
  );
};
