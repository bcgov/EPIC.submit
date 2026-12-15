import { ItemTypeForm } from "@/components/App/Configurations/ItemTypes/ItemTypeForm";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import { getAdminItemTypesQueryOptions, useGetAdminItemTypes } from "@/hooks/api/usePackageTypeAdmin";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { Alert, Grid } from "@mui/material";
import { createFileRoute, useParams } from "@tanstack/react-router";

const pageTitle = (itemType?: AdminItemType) =>
  itemType?.built_in_layout ? "View item type" : "Edit item type";

export const Route = createFileRoute("/staff/_staffLayout/configurations/item-types/$itemTypeId")({
  component: ItemTypePage,
  // Loads the item types for the breadcrumb title. A failure is left to the page, which shows its own error.
  loader: ({ context: { queryClient } }) =>
    queryClient.ensureQueryData(getAdminItemTypesQueryOptions()).catch(() => undefined),
  head: ({ loaderData, params }) => ({
    meta: [
      { title: "Configurations", path: "/staff/configurations" },
      { title: "Item Types", path: "/staff/configurations/item-types" },
      { title: pageTitle(loaderData?.find((item) => item.id === Number(params.itemTypeId))) },
    ],
  }),
});

function ItemTypePage() {
  const { itemTypeId } = useParams({
    from: "/staff/_staffLayout/configurations/item-types/$itemTypeId",
  });
  const id = Number(itemTypeId);
  const valid = Number.isInteger(id) && id > 0;
  const { data } = useGetAdminItemTypes();
  const itemType = data?.find((item) => item.id === id);
  return (
    <PageGrid>
      <Grid size={12}>
        <ContentBox
          mainLabel={pageTitle(itemType)}
          sx={{ width: "100%", height: "fit-content" }}
          contentBoxVariant="secondary"
        >
          {valid ? (
            <ItemTypeForm itemTypeId={id} />
          ) : (
            <Alert severity="error">This item type does not exist.</Alert>
          )}
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}