import { ItemTypeForm } from "@/components/App/Configurations/ItemTypes/ItemTypeForm";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import { Grid } from "@mui/material";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/staff/_staffLayout/configurations/item-types/new")({
  component: NewItemTypePage,
  head: () => ({
    meta: [
      { title: "Configurations", path: "/staff/configurations" },
      { title: "Item Types", path: "/staff/configurations/item-types" },
      { title: "New item type" },
    ],
  }),
});

function NewItemTypePage() {
  return (
    <PageGrid>
      <Grid size={12}>
        <ContentBox
          mainLabel="New item type"
          sx={{ width: "100%", height: "fit-content" }}
          contentBoxVariant="secondary"
        >
          <ItemTypeForm />
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}