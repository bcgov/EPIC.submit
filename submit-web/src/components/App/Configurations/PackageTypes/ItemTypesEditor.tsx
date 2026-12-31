import { useMemo } from "react";
import {
  Alert,
  Box,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import { Controller, useFieldArray, useFormContext } from "react-hook-form";
import { BCDesignTokens } from "epic.theme";
import { StatusChip } from "@/components/Shared/StatusChip";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { ConfigField } from "../ConfigField";
import { PackageTypeFormValues } from "./packageTypeFormUtils";

type ItemTypesEditorProps = Readonly<{
  /** Every configured item type that can be added. */
  catalog: AdminItemType[];
  /** Item types that existing packages already contain; they cannot be removed. */
  inUseIds: ReadonlySet<number>;
  /** Item types coded in the application (Management Plan, IEM): only their order can change. */
  fixed?: boolean;
  /** Packages already use the package type, so Required changes reach packages in progress. */
  locked?: boolean;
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
  locked = false,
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
      <BarBlueTitle title="Item types" />
      <Typography variant="body2" sx={{ mt: 1, mb: 2, color: BCDesignTokens.typographyColorSecondary }}>
        The sections of the package, in the order proponents and holders see them. Only item types from
        the Item Types tab can be added. Change their upload layout there.
      </Typography>
      {locked && (
        <Typography variant="body2" sx={{ mb: 2, color: BCDesignTokens.typographyColorSecondary }}>
          Changes to Required apply straight away, including to packages in progress. Proponents and
          holders must complete a newly required section before they can submit.
        </Typography>
      )}
      {fixed && (
        <Alert severity="info" sx={{ mb: 2 }}>
          The submission flow of this package type is coded in the application, so its item types cannot be
          added, removed or made optional. You can still change their order.
        </Alert>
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
                borderRadius: BCDesignTokens.layoutBorderRadiusMedium,
                p: 1,
                pl: 2,
              }}
            >
              <Box sx={{ flex: 1, minWidth: 200 }}>
                <Typography sx={{ fontWeight: BCDesignTokens.typographyFontWeightsBold }}>{name}</Typography>
                {inUse && !fixed && (
                  <Typography variant="body2" sx={{ color: BCDesignTokens.typographyColorSecondary }}>
                    Packages already contain this item type, so it can't be removed.
                  </Typography>
                )}
              </Box>
              {itemType && <StatusChip label={METHOD_LABEL[itemType.submission_method]} theme="neutral" />}
              {itemType?.built_in_layout && <StatusChip label="Built-in layout" theme="info" />}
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
              <IconButton aria-label={`Remove ${name}`} onClick={() => remove(index)} disabled={inUse || fixed}>
                <DeleteOutlinedIcon fontSize="small" />
              </IconButton>
            </Box>
          );
        })}
        {fields.length === 0 && (
          <Typography variant="body2" sx={{ fontStyle: "italic" }}>
            No item types yet.
          </Typography>
        )}
      </Stack>

      <ConfigField name="item_types" label="Add an item type" error={error}>
        {({ labelId, describedBy }) => (
          <TextField
            select
            size="small"
            value=""
            onChange={(event) =>
              append({ item_type_id: Number(event.target.value), is_required: true })
            }
            disabled={available.length === 0 || fixed}
            slotProps={{
              select: {
                labelId,
                SelectDisplayProps: { "aria-describedby": describedBy || undefined },
              },
            }}
            fullWidth
          >
            {available.map((itemType) => (
              <MenuItem key={itemType.id} value={itemType.id}>
                {itemType.name} ({METHOD_LABEL[itemType.submission_method]})
              </MenuItem>
            ))}
          </TextField>
        )}
      </ConfigField>

    </Box>
  );
};
