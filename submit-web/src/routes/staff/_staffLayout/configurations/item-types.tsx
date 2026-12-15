import { ItemTypesList } from "@/components/App/Configurations/ItemTypes/ItemTypesList";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import { Grid, Typography } from "@mui/material";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/staff/_staffLayout/configurations/item-types")({
  component: ItemTypesPage,
  head: () => ({
    meta: [
      { title: "Configurations", path: "/staff/configurations" },
      { title: "Item Types", path: "/staff/configurations/item-types" },
    ],
  }),
});

function ItemTypesPage() {
  return (
    <PageGrid>
      <Grid size={12}>
        <ContentBox
          mainLabel="Item Types"
          sx={{ width: "100%", height: "fit-content" }}
          contentBoxVariant="secondary"
        >
          <Typography variant="subtitle1" sx={{ mb: 2 }}>
            Item types are the sections of a package. Each item type has its own upload configuration.
            Package types only pick from the item types listed here, so changing an item type changes
            every package type that uses it. To vary a section for one package type, create a copy of the
            item type and assign the copy.
          </Typography>
          <ItemTypesList />
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}
