import { useEffect, useMemo, useState } from "react";
import { Box, MenuItem, Stack, Switch, TextField } from "@mui/material";
import { Column, DataTable } from "@/components/Shared/DataTable";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import { useGetAdminPhases } from "@/hooks/api/usePhaseAdmin";
import { AdminPhase } from "@/models/PackageTypeAdmin";
import { PhaseSubmitDialog } from "./PhaseSubmitDialog";

const ALL = "";
const ENABLED = "enabled";
const NOT_ENABLED = "not-enabled";

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

export const PhasesList = () => {
  const { data = [], isPending, isError } = useGetAdminPhases();
  const [searchText, setSearchText] = useState("");
  const [workType, setWorkType] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [pending, setPending] = useState<{ phase: AdminPhase; enable: boolean } | null>(null);

  useEffect(() => {
    if (isError) notify.error("Error fetching phases");
  }, [isError]);

  const workTypes = useMemo(
    () =>
      Array.from(
        new Set(data.map((phase) => phase.work_type_name).filter((name): name is string => Boolean(name))),
      ).sort((a, b) => a.localeCompare(b)),
    [data],
  );

  const rows = useMemo(() => {
    const search = normalize(searchText);
    return data.filter((phase) => {
      if (workType && phase.work_type_name !== workType) return false;
      if (status === ENABLED && !phase.enable_submit) return false;
      if (status === NOT_ENABLED && phase.enable_submit) return false;
      if (!search) return true;
      return [phase.label, phase.name, phase.ea_act_name, phase.work_type_name]
        .filter(Boolean)
        .some((value) => normalize(String(value)).includes(search));
    });
  }, [data, searchText, workType, status]);

  const columns: Column<AdminPhase>[] = useMemo(
    () => [
      {
        id: "ea_act",
        label: "EA Act",
        width: "16%",
        sortable: true,
        getValue: (row) => row.ea_act_name,
        renderCell: (row) => row.ea_act_name ?? "",
      },
      {
        id: "work_type",
        label: "Work type",
        width: "16%",
        sortable: true,
        getValue: (row) => row.work_type_name,
        renderCell: (row) => row.work_type_name ?? "",
      },
      {
        id: "phase",
        label: "Phase",
        width: "26%",
        sortable: true,
        getValue: (row) => row.label,
        renderCell: (row) => row.label,
      },
      {
        id: "works",
        label: "Works in phase",
        width: "12%",
        sortable: true,
        getValue: (row) => String(row.work_count).padStart(6, "0"),
        renderCell: (row) => row.work_count,
      },
      {
        id: "package_types",
        label: "Package types",
        width: "12%",
        sortable: true,
        getValue: (row) => String(row.package_type_count).padStart(4, "0"),
        renderCell: (row) => row.package_type_count,
      },
      {
        id: "enable_submit",
        label: "Submissions",
        width: "18%",
        sortable: true,
        getValue: (row) => (row.enable_submit ? "enabled" : "off"),
        renderCell: (row) => (
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Switch
              checked={row.enable_submit}
              onChange={() => setPending({ phase: row, enable: !row.enable_submit })}
              slotProps={{ input: { "aria-label": `Submissions for ${row.label}` } }}
            />
            <span>{row.enable_submit ? "Enabled" : "Off"}</span>
          </Stack>
        ),
      },
    ],
    [],
  );

  return (
    <Box>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ mb: 2 }}>
        <TextField
          label="Search phases"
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
          <MenuItem value={ALL}>All work types</MenuItem>
          {workTypes.map((name) => (
            <MenuItem key={name} value={name}>
              {name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Submissions"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          size="small"
          sx={{ minWidth: 200 }}
          slotProps={{ select: { displayEmpty: true } }}
        >
          <MenuItem value={ALL}>All</MenuItem>
          <MenuItem value={ENABLED}>Enabled</MenuItem>
          <MenuItem value={NOT_ENABLED}>Not enabled</MenuItem>
        </TextField>
      </Stack>
      <DataTable
        columns={columns}
        data={rows}
        isLoading={isPending}
        isError={isError}
        errorMessage="Error fetching phases"
        emptyMessage="No phases found"
        getRowId={(row) => row.id}
        defaultSortKey="work_type"
        defaultSortOrder="asc"
        sortable
      />
      {pending && (
        <PhaseSubmitDialog
          open
          phase={pending.phase}
          enable={pending.enable}
          onClose={() => setPending(null)}
        />
      )}
    </Box>
  );
};
