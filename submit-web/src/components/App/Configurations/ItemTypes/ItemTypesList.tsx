import { useMemo, useState } from "react";
import { Box, Button, MenuItem, Stack, TextField } from "@mui/material";
import { useNavigate } from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { Column, DataTable } from "@/components/Shared/DataTable";
import { StatusChip } from "@/components/Shared/StatusChip";
import { SubmitLink } from "@/components/Shared/Text/SubmitLink";
import { useGetAdminItemTypes } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { ITEM_TYPES_PATH, METHOD_LABEL, groupedUsage } from "./itemTypeFormUtils";

const ALL = "";
const UPLOAD = "DOCUMENT_UPLOAD";
const FORM = "FORM_SUBMISSION";

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

export const ItemTypesList = () => {
  const navigate = useNavigate();
  const { data = [], isPending, isError } = useGetAdminItemTypes();
  const [searchText, setSearchText] = useState("");
  const [method, setMethod] = useState(ALL);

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
        width: "28%",
        sortable: true,
        getValue: (row) => row.name,
        renderCell: (row) => row.name,
      },
      {
        id: "method",
        label: "Method",
        width: "18%",
        sortable: true,
        getValue: (row) => row.submission_method,
        renderCell: (row) => (
          <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: "wrap", alignItems: "flex-start" }}>
            <StatusChip label={METHOD_LABEL[row.submission_method]} theme="neutral" />
            {row.built_in_layout && <StatusChip label="Built-in layout" theme="info" />}
          </Stack>
        ),
      },
      {
        id: "package_types",
        label: "Used by package types",
        width: "34%",
        sortable: true,
        getValue: (row) => String(row.package_types.length).padStart(4, "0"),
        renderCell: (row) => (row.package_types.length ? groupedUsage(row).join(", ") : "Not used"),
      },
      {
        id: "packages",
        label: "Packages",
        width: "10%",
        sortable: true,
        getValue: (row) => String(row.item_count ?? 0).padStart(6, "0"),
        renderCell: (row) => row.item_count ?? 0,
      },
      {
        id: "actions",
        label: "Actions",
        width: "10%",
        sortable: false,
        renderCell: (row) => {
          const action = row.built_in_layout ? "View" : "Edit";
          return (
            <SubmitLink
              component="button"
              aria-label={`${action} ${row.name}`}
              sx={{ textDecoration: "underline", color: BCDesignTokens.typographyColorLink }}
              onClick={() => navigate({ to: `${ITEM_TYPES_PATH}/${row.id}` })}
            >
              {action}
            </SubmitLink>
          );
        },
      },
    ],
    [navigate],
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
        <Button variant="contained" onClick={() => navigate({ to: `${ITEM_TYPES_PATH}/new` })}>
          New item type
        </Button>
      </Stack>
      <DataTable
        columns={columns}
        data={rows}
        isLoading={isPending}
        isError={isError}
        errorMessage="Item types could not be loaded. Refresh the page to try again."
        emptyMessage="No item types match your search or filter."
        getRowId={(row) => row.id}
        defaultSortKey="name"
        defaultSortOrder="asc"
      />
    </Box>
  );
};
