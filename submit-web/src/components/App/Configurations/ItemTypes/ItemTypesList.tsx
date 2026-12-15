import { useEffect, useMemo, useState } from "react";
import { Box, Button, Chip, Link as MuiLink, MenuItem, Stack, TextField, Tooltip } from "@mui/material";
import { Column, DataTable } from "@/components/Shared/DataTable";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useGetAdminItemTypes } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { ChangeMethodDialog } from "../PackageTypes/ChangeMethodDialog";
import { NewItemTypeDialog } from "../PackageTypes/NewItemTypeDialog";
import { UploadConfigEditor } from "../PackageTypes/UploadConfigEditor";

const ALL = "";
const UPLOAD = "DOCUMENT_UPLOAD";
const FORM = "FORM_SUBMISSION";

const METHOD_LABEL: Record<AdminItemType["submission_method"], string> = {
  DOCUMENT_UPLOAD: "Document upload",
  FORM_SUBMISSION: "Form",
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

/** Why the submission method cannot change, or undefined when it can. */
const methodLockReason = (itemType: AdminItemType): string | undefined => {
  if (itemType.built_in_layout) return "The submission method of this item type is coded in the application.";
  const count = itemType.item_count ?? 0;
  if (count > 0) return `${count} package(s) already contain this item type.`;
  return undefined;
};

export const ItemTypesList = () => {
  const { data = [], isPending, isError } = useGetAdminItemTypes();
  const [searchText, setSearchText] = useState("");
  const [method, setMethod] = useState(ALL);
  const [creating, setCreating] = useState(false);
  const [configuringId, setConfiguringId] = useState<number | null>(null);
  const [changingMethodId, setChangingMethodId] = useState<number | null>(null);

  useEffect(() => {
    if (isError) notify.error("Error fetching item types");
  }, [isError]);

  // Dialogs look the item type up by id so they always show the latest saved data.
  const configuring = data.find((itemType) => itemType.id === configuringId);
  const changingMethod = data.find((itemType) => itemType.id === changingMethodId);

  const rows = useMemo(() => {
    const search = normalize(searchText);
    return data.filter((itemType) => {
      if (method && itemType.submission_method !== method) return false;
      if (!search) return true;
      return [itemType.name, ...itemType.package_types.map((item) => item.title || item.name)].some(
        (value) => normalize(value).includes(search),
      );
    });
  }, [data, searchText, method]);

  const columns: Column<AdminItemType>[] = useMemo(
    () => [
      {
        id: "name",
        label: "Name",
        width: "26%",
        sortable: true,
        getValue: (row) => row.name,
        renderCell: (row) => row.name,
      },
      {
        id: "method",
        label: "Method",
        width: "16%",
        sortable: true,
        getValue: (row) => row.submission_method,
        renderCell: (row) => (
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
            <Chip size="small" variant="outlined" label={METHOD_LABEL[row.submission_method]} />
            {row.built_in_layout && <Chip size="small" label="Built-in layout" />}
          </Stack>
        ),
      },
      {
        id: "package_types",
        label: "Used by package types",
        width: "30%",
        sortable: true,
        getValue: (row) => String(row.package_types.length).padStart(4, "0"),
        renderCell: (row) =>
          row.package_types.length
            ? row.package_types.map((item) => item.title || item.name).join(", ")
            : "Not used",
      },
      {
        id: "packages",
        label: "Packages",
        width: "8%",
        sortable: true,
        getValue: (row) => String(row.item_count ?? 0).padStart(6, "0"),
        renderCell: (row) => row.item_count ?? 0,
      },
      {
        id: "actions",
        label: "Actions",
        width: "20%",
        sortable: false,
        renderCell: (row) => {
          const lockReason = methodLockReason(row);
          return (
            <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
              {row.submission_method === UPLOAD && (
                <MuiLink
                  component="button"
                  aria-label={`${row.built_in_layout ? "View" : "Configure"} upload of ${row.name}`}
                  onClick={() => setConfiguringId(row.id)}
                >
                  {row.built_in_layout ? "View upload" : "Configure upload"}
                </MuiLink>
              )}
              <Tooltip title={lockReason ?? ""}>
                <span>
                  <MuiLink
                    component="button"
                    aria-label={`Change submission method of ${row.name}`}
                    onClick={() => setChangingMethodId(row.id)}
                    disabled={Boolean(lockReason)}
                  >
                    Change method
                  </MuiLink>
                </span>
              </Tooltip>
            </Stack>
          );
        },
      },
    ],
    [],
  );

  return (
    <Box>
      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={2}
        sx={{ mb: 2, alignItems: { md: "flex-start" }, justifyContent: "space-between" }}
      >
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ flex: 1 }}>
          <TextField
            label="Search item types"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            size="small"
            sx={{ minWidth: 280 }}
          />
          <TextField
            select
            label="Method"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
            size="small"
            sx={{ minWidth: 220 }}
            slotProps={{ select: { displayEmpty: true } }}
          >
            <MenuItem value={ALL}>All methods</MenuItem>
            <MenuItem value={UPLOAD}>{METHOD_LABEL[UPLOAD]}</MenuItem>
            <MenuItem value={FORM}>{METHOD_LABEL[FORM]}</MenuItem>
          </TextField>
        </Stack>
        <Button variant="contained" onClick={() => setCreating(true)}>
          New item type
        </Button>
      </Stack>
      <DataTable
        columns={columns}
        data={rows}
        isLoading={isPending}
        isError={isError}
        errorMessage="Error fetching item types"
        emptyMessage="No item types found"
        getRowId={(row) => row.id}
        defaultSortKey="name"
        defaultSortOrder="asc"
      />
      <NewItemTypeDialog
        open={creating}
        itemTypes={data}
        onClose={() => setCreating(false)}
        onCreated={() => setCreating(false)}
      />
      {configuring && (
        <UploadConfigEditor open itemType={configuring} onClose={() => setConfiguringId(null)} />
      )}
      {changingMethod && (
        <ChangeMethodDialog
          open
          itemType={changingMethod}
          onClose={() => setChangingMethodId(null)}
          onSaved={() => setChangingMethodId(null)}
        />
      )}
    </Box>
  );
};
