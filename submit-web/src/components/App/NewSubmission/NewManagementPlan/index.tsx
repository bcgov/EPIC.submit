import { getConsultationParties } from "@/models/Condition";
import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  CircularProgress,
  FormControl,
  FormControlLabel,
  FormLabel,
  Grid,
  Link,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import { useNavigate } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { PROJECT_STATUS } from "@/components/Shared/ProjectStatus/constants";
import {
  useManagementPlans,
  useStartManagementPlan,
} from "@/hooks/api/useManagementPlans";
import { managementPlansTitle, PlanSelection } from "@/models/ManagementPlan";
import { AccountProject } from "@/models/Project";
import { AppConfig } from "@/utils/config";
import { NewSubmissionCard } from "../NewSubmissionCard";
import { SupportingConditions } from "./SupportingConditions";

type Props = { accountProject: AccountProject; selection: PlanSelection };

export function NewManagementPlan({ accountProject, selection }: Props) {
  const navigate = useNavigate();
  const { project, id } = accountProject;
  const listing = useManagementPlans(id);
  const start = useStartManagementPlan(id);
  const [supporting, setSupporting] = useState<number[]>([]);
  const [correct, setCorrect] = useState(true);
  const pending = listing.data?.groups.find(
    (group) => group.group === "not_started",
  );
  const matchesSelection = (row: PlanSelection) =>
    row.type === selection.type &&
    row.condition_number === selection.condition_number &&
    row.plan_name === selection.plan_name;
  const requirement = pending?.rows?.find(matchesSelection);
  // A plan with a package always opens that package, never the creation screen.
  const startedPackageId =
    pending && pending.rows !== null
      ? pending.started_plans?.find(matchesSelection)?.package_id
      : undefined;
  const attributes = requirement?.main_condition.condition_attributes;
  const parties = getConsultationParties(attributes?.parties_required_to_be_consulted);
  const backToProject = () =>
    navigate({
      to: "/proponent/projects/$projectId",
      params: { projectId: String(id) },
    });
  // Replace history so Back from the package returns to the project card.
  const openPackage = useCallback(
    (packageId: number) =>
      navigate({
        to: `/proponent/projects/${id}/submission-packages/${packageId}`,
        replace: true,
      }),
    [id, navigate],
  );
  const submit = () =>
    start.mutate(
      { ...selection, supporting_condition_numbers: supporting },
      { onSuccess: (pkg) => openPackage(pkg.id) },
    );

  useEffect(() => {
    if (startedPackageId !== undefined) openPackage(startedPackageId);
  }, [startedPackageId, openPackage]);

  if (listing.isPending || startedPackageId !== undefined)
    return <CircularProgress aria-label="Loading selected plan" />;
  if (listing.isError || (pending && pending.rows === null)) {
    return (
      <Alert
        severity="error"
        action={<Button onClick={() => listing.refetch()}>Retry</Button>}
      >
        Could not load the selected plan.
      </Alert>
    );
  }
  if (!requirement)
    return (
      <Alert
        severity="info"
        action={<Button onClick={backToProject}>Back to project</Button>}
      >
        This plan is no longer available to start.
      </Alert>
    );

  return (
    <Grid size={12}>
      <NewSubmissionCard
        mainLabel={project.name}
        topLabel={project.proponent?.name}
        bottomLabel={
          project.ea_certificate ? `EAC # ${project.ea_certificate}` : ""
        }
        submissionName={managementPlansTitle}
        barTitle={selection.plan_name}
        status={PROJECT_STATUS.POST_DECISION}
      >
        <Stack spacing={3} sx={{ width: "100%", p: 1 }}>
          <BarBlueTitle title="Create New Submission" fullWidth bold={false} />
          <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
            <Typography sx={{ fontWeight: "bold" }}>
              Condition {selection.condition_number} -{" "}
              {requirement.main_condition.condition_name || selection.plan_name}
            </Typography>
            <SupportingConditions
              projectGuid={project.epic_guid}
              mainNumber={selection.condition_number}
              selected={supporting}
              onChange={setSupporting}
            />
          </Stack>
          {attributes?.requires_consultation === "true" && (
            <Stack spacing={1}>
              <Typography sx={{ fontWeight: "bold" }}>
                Consultation Required
              </Typography>
              {parties.length > 0 && (
                <>
                  <Typography sx={{ fontWeight: "bold" }}>
                    List of parties to be consulted:
                  </Typography>
                  <ul>
                    {parties.map((party) => (
                      <li key={party}>{party}</li>
                    ))}
                  </ul>
                </>
              )}
            </Stack>
          )}
          <FormControl>
            <FormLabel id="confirm-plan">Is this correct?</FormLabel>
            <RadioGroup
              aria-labelledby="confirm-plan"
              value={correct ? "yes" : "no"}
              onChange={(event) => setCorrect(event.target.value === "yes")}
            >
              <FormControlLabel
                value="yes"
                control={<Radio />}
                label="Yes, this information is correct"
              />
              <FormControlLabel
                value="no"
                control={<Radio />}
                label="No, this information is incorrect"
              />
            </RadioGroup>
            {!correct && (
              <Alert severity="warning">
                If the information displayed is incorrect, please contact the
                EAO at{" "}
                <Link href={`mailto:${AppConfig.supportMpEmail}`}>
                  {AppConfig.supportMpEmail}
                </Link>
              </Alert>
            )}
          </FormControl>
          {start.isError && (
            <Alert severity="error">
              {isAxiosError(start.error) &&
              typeof start.error.response?.data?.message === "string"
                ? start.error.response.data.message
                : "Could not create the submission. Please try again."}
            </Alert>
          )}
          <Stack direction="row" spacing={2}>
            <Button
              variant="text"
              onClick={backToProject}
              disabled={start.isPending}
            >
              Cancel
            </Button>
            <Button onClick={submit} disabled={start.isPending}>
              Create Submission
            </Button>
          </Stack>
        </Stack>
      </NewSubmissionCard>
    </Grid>
  );
}
