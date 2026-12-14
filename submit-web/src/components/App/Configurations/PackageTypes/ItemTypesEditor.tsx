import { useMemo } from "react";
import {
  Alert,
  Box,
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
import { PackageTypeFormValues } from "./packageTypeFormUtils";

type ItemTypesEditorProps = Readonly<{
  /** Every configured item type that can be added. */
  catalog: AdminItemType[];
  /** Item types that existing packages already contain; they cannot be removed. */
  inUseIds: ReadonlySet<number>;
  /** Item types coded in the application (Management Plan, IEM): only their order can change. */
  fixed?: boolean;
  error?: string;
}>;

const METHOD_LABEL: Record<AdminItemType["submission_method"], string> = {
  DOCUMENT_UPLOAD: "Document upload",
  FORM_SUBMISSION: "Form",
};

export const ItemTypesEditor = ({
  catalog,
  inUseIds,
  fixed = false,
  error,
}: ItemTypesEditorProps) => {
  const { control } = useFormContext<PackageTypeFormValues>();
  const { fields, append, remove, move } = useFieldArray({ control, name: "item_types" });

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
        The sections of the package, in the order proponents see them. Only item types already configured on the Item Types tab can be added; change their upload configuration there.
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
          label="Add an item type"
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
      </Stack>

    </Box>
  );
};
