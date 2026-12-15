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
            EPIC.submit accepts submissions for a work only while the work is in a phase with submissions
            turned on. Turning on a phase lets the works in it be onboarded and offers proponents the
            package types set up for that phase.
          </Typography>
          <PhasesList />
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}
