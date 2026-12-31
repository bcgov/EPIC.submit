import { useState } from "react";
import { Button } from "@mui/material";
import { UploadConfig } from "@/models/PackageTypeAdmin";
import { ItemTypePreview } from "./ItemTypePreview";
import { PreviewDialog } from "./PreviewDialog";

type ItemTypePreviewButtonProps = Readonly<{
  /** Item type name, shown as the section name. */
  name: string;
  /** The layout to show, including unsaved edits; read when the preview opens. */
  config: UploadConfig;
}>;

/** "Preview item" button that opens the proponent upload page of the item type with sample data. */
export const ItemTypePreviewButton = ({ name, config }: ItemTypePreviewButtonProps) => {
  const [shown, setShown] = useState<UploadConfig | null>(null);
  return (
    <>
      <Button variant="outlined" onClick={() => setShown(config)}>
        Preview item
      </Button>
      {shown && (
        <PreviewDialog open title={`Preview: ${name || "New item type"}`} onClose={() => setShown(null)}>
          <ItemTypePreview name={name} config={shown} />
        </PreviewDialog>
      )}
    </>
  );
};
