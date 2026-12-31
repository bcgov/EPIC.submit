import { PackageTypesList } from "@/components/App/Configurations/PackageTypes/PackageTypesList";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import { Grid, Typography } from "@mui/material";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/staff/_staffLayout/configurations/package-types/",
)({
  component: PackageTypesPage,
  head: () => ({
    meta: [
      { title: "Configurations", path: "/staff/configurations" },
      { title: "Package Types", path: "/staff/configurations/package-types" },
    ],
  }),
});

function PackageTypesPage() {
  return (
    <PageGrid>
      <Grid size={12}>
        <ContentBox
          mainLabel="Package Types"
          sx={{ width: "100%", height: "fit-content" }}
          contentBoxVariant="secondary"
        >
          <Typography variant="body1" sx={{ mb: 2 }}>
            Package types decide which submissions a work offers in each phase, which sections each
            submission has and how staff review it. Set up the sections first on the Item Types tab, then
            pick them here.
          </Typography>
          <PackageTypesList />
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}
