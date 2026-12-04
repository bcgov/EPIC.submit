import { PhasesList } from "@/components/App/Configurations/Phases/PhasesList";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import { Grid, Typography } from "@mui/material";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/staff/_staffLayout/configurations/phases")({
  component: PhasesPage,
  head: () => ({
    meta: [
      { title: "Configurations", path: "/staff/configurations" },
      { title: "Phases", path: "/staff/configurations/phases" },
    ],
  }),
});

function PhasesPage() {
  return (
    <PageGrid>
      <Grid size={12}>
        <ContentBox
          mainLabel="Phases"
          sx={{ width: "100%", height: "fit-content" }}
          contentBoxVariant="secondary"
        >
          <Typography variant="subtitle1" sx={{ mb: 2 }}>
            EPIC.submit only accepts submissions for a work while it is in a phase with submissions
            enabled. Turning a phase on makes the works in it eligible for onboarding and offers the
            package types configured for the phase.
          </Typography>
          <PhasesList />
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}
