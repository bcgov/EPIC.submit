import { Alert, Skeleton } from "@mui/material";
import { useGetAdminItemTypes } from "@/hooks/api/usePackageTypeAdmin";
import { EditItemTypeForm } from "./EditItemTypeForm";
import { ItemTypeView } from "./ItemTypeView";
import { NewItemTypeForm } from "./NewItemTypeForm";

type ItemTypeFormProps = Readonly<{
  /** Omit to create an item type. */
  itemTypeId?: number;
}>;

/** The New, Edit and View item type pages: loads the item types and shows the matching form. */
export const ItemTypeForm = ({ itemTypeId }: ItemTypeFormProps) => {
  const { data: itemTypes = [], isPending, isError } = useGetAdminItemTypes();

  if (isPending) {
    return <Skeleton variant="rectangular" height={320} data-testid="item-type-form-loading" />;
  }
  if (isError) {
    return <Alert severity="error">Item types could not be loaded. Refresh the page to try again.</Alert>;
  }
  if (itemTypeId === undefined) {
    return <NewItemTypeForm itemTypes={itemTypes} />;
  }
  const itemType = itemTypes.find((item) => item.id === itemTypeId);
  if (!itemType) {
    return <Alert severity="error">This item type does not exist.</Alert>;
  }
  if (itemType.built_in_layout) {
    return <ItemTypeView itemType={itemType} />;
  }
  // A new method or a removed layout starts the layout section again from the saved item type.
  const key = `${itemType.id}-${itemType.submission_method}-${itemType.upload_config ? "layout" : "none"}`;
  return <EditItemTypeForm key={key} itemType={itemType} />;
};
