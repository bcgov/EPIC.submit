import { ItemTypesList } from "@/components/App/Configurations/ItemTypes/ItemTypesList";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import { Grid, Typography } from "@mui/material";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/staff/_staffLayout/configurations/item-types/")({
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
          <Typography variant="body1" sx={{ mb: 2 }}>
            Item types are the sections of a package. Package types pick from the item types listed here,
            so changing an item type&apos;s upload layout or method changes every package type that uses it.
            To change a section for one package type only, create a new item type that copies it and use the
            copy in that package type. Item types can&apos;t be renamed or deleted.
          </Typography>
          <ItemTypesList />
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}