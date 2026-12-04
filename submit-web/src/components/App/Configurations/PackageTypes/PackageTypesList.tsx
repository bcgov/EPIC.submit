import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Link as MuiLink,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import WarningAmberOutlinedIcon from "@mui/icons-material/WarningAmberOutlined";
import { useNavigate } from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { Column, DataTable } from "@/components/Shared/DataTable";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useGetAdminPackageTypes } from "@/hooks/api/usePackageTypeAdmin";
import { PackageTypeSummary } from "@/models/PackageTypeAdmin";
import { ImportPackageTypeDialog } from "./ImportPackageTypeDialog";

const ALL_WORK_TYPES = "";
const NO_PHASE = "No phase range";

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

const phaseRange = (row: PackageTypeSummary) => {
  if (!row.phase_name) return NO_PHASE;
  return row.end_phase_name && row.end_phase_name !== row.phase_name
    ? `${row.phase_name} → ${row.end_phase_name}`
    : row.phase_name;
};

const hidesPackageType = (row: PackageTypeSummary) =>
  row.start_phase_enable_submit === false || row.end_phase_enable_submit === false;

export const PackageTypesList = () => {
  const navigate = useNavigate();
  const { data = [], isPending, isError } = useGetAdminPackageTypes();
  const [searchText, setSearchText] = useState("");
  const [workType, setWorkType] = useState(ALL_WORK_TYPES);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (isError) notify.error("Error fetching package types");
  }, [isError]);

  const workTypes = useMemo(
    () =>
      Array.from(
        new Set(data.map((row) => row.work_type_name).filter((name): name is string => Boolean(name))),
      ).sort((a, b) => a.localeCompare(b)),
    [data],
  );

  const rows = useMemo(() => {
    const search = normalize(searchText);
    return data.filter((row) => {
      if (workType && row.work_type_name !== workType) return false;
      if (!search) return true;
      return [row.name, row.title, row.work_type_name, row.ea_act_name, phaseRange(row)]
        .filter(Boolean)
        .some((value) => normalize(String(value)).includes(search));
    });
  }, [data, searchText, workType]);

  const columns: Column<PackageTypeSummary>[] = useMemo(
    () => [
      {
        id: "name",
        label: "Package type",
        width: "22%",
        sortable: true,
        getValue: (row) => row.title ?? row.name,
        renderCell: (row) => (
          <Box>
            <Typography sx={{ fontWeight: 700 }}>{row.title || row.name}</Typography>
            <Typography variant="caption" sx={{ color: BCDesignTokens.typographyColorPlaceholder }}>
              {row.name}
            </Typography>
          </Box>
        ),
      },
      {
        id: "work",
        label: "EA Act / Work type",
        width: "16%",
        sortable: true,
        getValue: (row) => `${row.ea_act_name ?? ""} ${row.work_type_name ?? ""}`,
        renderCell: (row) => (row.ea_act_name ? `${row.ea_act_name} / ${row.work_type_name}` : "Not tied to a work"),
      },
      {
        id: "phases",
        label: "Phases",
        width: "20%",
        sortable: true,
        getValue: (row) => phaseRange(row),
        renderCell: (row) => (
          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
            <span>{phaseRange(row)}</span>
            {hidesPackageType(row) && (
              <Tooltip title="A phase in this range does not accept submissions, so the package type is not offered there.">
                <WarningAmberOutlinedIcon
                  fontSize="small"
                  aria-label="Phase does not accept submissions"
                  htmlColor={BCDesignTokens.supportBorderColorWarning}
                />
              </Tooltip>
            )}
          </Stack>
        ),
      },
      {
        id: "approval",
        label: "Approval",
        width: "8%",
        sortable: true,
        getValue: (row) => row.approval_type ?? "",
        renderCell: (row) => (row.approval_type ? `Type ${row.approval_type}` : "None"),
      },
      {
        id: "flags",
        label: "Settings",
        width: "14%",
        sortable: false,
        renderCell: (row) => (
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
            {row.mandatory && <Chip size="small" label="Mandatory" />}
            <Chip size="small" variant="outlined" label={row.versioning_enabled ? "Versioned" : "No versions"} />
          </Stack>
        ),
      },
      {
        id: "items",
        label: "Items",
        width: "6%",
        sortable: true,
        getValue: (row) => String(row.item_type_count).padStart(4, "0"),
        renderCell: (row) => row.item_type_count,
      },
      {
        id: "packages",
        label: "Packages",
        width: "7%",
        sortable: true,
        getValue: (row) => String(row.package_count).padStart(6, "0"),
        renderCell: (row) => row.package_count,
      },
      {
        id: "actions",
        label: "Actions",
        width: "7%",
        sortable: false,
        renderCell: (row) => (
          <MuiLink
            component="button"
            aria-label={`Edit ${row.title || row.name}`}
            sx={{ textDecoration: "none", "&:hover": { textDecoration: "underline", cursor: "pointer" } }}
            onClick={() => navigate({ to: `/staff/configurations/package-types/${row.id}` })}
          >
            Edit
          </MuiLink>
        ),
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
            label="Search package types"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            size="small"
            sx={{ minWidth: 280 }}
          />
          <TextField
            select
            label="Work type"
            value={workType}
            onChange={(event) => setWorkType(event.target.value)}
            size="small"
            sx={{ minWidth: 220 }}
            slotProps={{ select: { displayEmpty: true } }}
          >
            <MenuItem value={ALL_WORK_TYPES}>All work types</MenuItem>
            {workTypes.map((name) => (
              <MenuItem key={name} value={name}>
                {name}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => setImporting(true)}>
            Import
          </Button>
          <Button
            variant="contained"
            onClick={() => navigate({ to: "/staff/configurations/package-types/new" })}
          >
            New package type
          </Button>
        </Stack>
      </Stack>
      <ImportPackageTypeDialog
        open={importing}
        onClose={() => setImporting(false)}
        onImported={(result) => {
          setImporting(false);
          if (result.package_type.id) {
            navigate({ to: `/staff/configurations/package-types/${result.package_type.id}` });
          }
        }}
      />
      <DataTable
        columns={columns}
        data={rows}
        isLoading={isPending}
        isError={isError}
        errorMessage="Error fetching package types"
        emptyMessage="No package types found"
        getRowId={(row) => row.id}
        defaultSortKey="name"
        defaultSortOrder="asc"
      />
    </Box>
  );
};
