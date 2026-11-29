import { useState } from "react";
import {
  Alert,
  Button,
  CircularProgress,
  Stack,
  TextField,
  MenuItem,
} from "@mui/material";
import { useGetConditions } from "@/hooks/useConditions";

type Props = {
  projectGuid: string;
  mainNumber: number;
  selected: number[];
  onChange: (numbers: number[]) => void;
};

export function SupportingConditions({
  projectGuid,
  mainNumber,
  selected,
  onChange,
}: Props) {
  const [adding, setAdding] = useState(false);
  // Supporting conditions can already have a started package, so use the full approved list.
  const conditions = useGetConditions({
    projectId: projectGuid,
    includeAttributes: true,
    enabled: adding,
  });
  const options = new Map<number, string>();
  for (const condition of conditions.data ?? []) {
    const number = condition.condition_number;
    if (
      number !== null &&
      number !== mainNumber &&
      !selected.includes(number)
    ) {
      options.set(number, condition.condition_name ?? "");
    }
  }

  return (
    <>
      {selected.map((number) => (
        <Stack
          key={number}
          direction="row"
          spacing={1}
          sx={{ alignItems: "center" }}
        >
          <span>Condition {number}</span>
          <Button
            variant="text"
            aria-label={`Remove condition ${number}`}
            onClick={() =>
              onChange(selected.filter((value) => value !== number))
            }
          >
            Remove
          </Button>
        </Stack>
      ))}
      {adding ? (
        <>
          {conditions.isLoading && (
            <CircularProgress
              size={20}
              aria-label="Loading supporting conditions"
            />
          )}
          {conditions.isError && (
            <Alert
              severity="error"
              action={
                <Button onClick={() => conditions.refetch()}>Retry</Button>
              }
            >
              Could not load supporting conditions.
            </Alert>
          )}
          {conditions.isSuccess &&
            (options.size ? (
              <TextField
                select
                label="Supporting condition"
                value=""
                sx={{ minWidth: 260 }}
                onChange={(event) => {
                  onChange([...selected, Number(event.target.value)]);
                  setAdding(false);
                }}
              >
                {Array.from(options, ([number, name]) => (
                  <MenuItem key={number} value={number}>
                    Condition {number}
                    {name && ` - ${name}`}
                  </MenuItem>
                ))}
              </TextField>
            ) : (
              <span>No other supporting conditions are available.</span>
            ))}
          <Button variant="text" onClick={() => setAdding(false)}>
            Close condition picker
          </Button>
        </>
      ) : (
        <Button
          variant="text"
          sx={{ p: 0, textDecoration: "underline" }}
          onClick={() => setAdding(true)}
        >
          + Add another condition
        </Button>
      )}
    </>
  );
}
