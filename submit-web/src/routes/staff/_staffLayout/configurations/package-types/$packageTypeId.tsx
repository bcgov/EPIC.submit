import { PackageTypeForm } from "@/components/App/Configurations/PackageTypes/PackageTypeForm";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import { Alert, Grid } from "@mui/material";
import { createFileRoute, useParams } from "@tanstack/react-router";

export const Route = createFileRoute(
  "/staff/_staffLayout/configurations/package-types/$packageTypeId",
)({
  component: EditPackageTypePage,
  head: () => ({
    meta: [
      { title: "Configurations", path: "/staff/configurations" },
      { title: "Package Types", path: "/staff/configurations/package-types" },
      { title: "Edit package type" },
    ],
  }),
});

function EditPackageTypePage() {
  const { packageTypeId } = useParams({
    from: "/staff/_staffLayout/configurations/package-types/$packageTypeId",
  });
  const id = Number(packageTypeId);

  return (
    <PageGrid>
      <Grid size={12}>
        <ContentBox
          mainLabel="Edit package type"
          sx={{ width: "100%", height: "fit-content" }}
          contentBoxVariant="secondary"
        >
          {Number.isInteger(id) && id > 0 ? (
            <PackageTypeForm packageTypeId={id} />
          ) : (
            <Alert severity="error">This package type does not exist.</Alert>
          )}
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}
