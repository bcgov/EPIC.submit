import { PackageTypeForm } from "@/components/App/Configurations/PackageTypes/PackageTypeForm";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import { Grid } from "@mui/material";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/staff/_staffLayout/configurations/package-types/new",
)({
  component: NewPackageTypePage,
  head: () => ({
    meta: [
      { title: "Configurations", path: "/staff/configurations" },
      { title: "Package Types", path: "/staff/configurations/package-types" },
      { title: "New package type" },
    ],
  }),
});

function NewPackageTypePage() {
  return (
    <PageGrid>
      <Grid size={12}>
        <ContentBox
          mainLabel="New package type"
          sx={{ width: "100%", height: "fit-content" }}
          contentBoxVariant="secondary"
        >
          <PackageTypeForm />
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}
