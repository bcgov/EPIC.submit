import { UploadConfig } from "@/models/PackageTypeAdmin";
import { isBlankRichText } from "@/components/App/DocumentUpload/introHtml";

export const GEO_DEFAULT_TITLE = "Geospatial File(s) Upload";
export const GEO_DEFAULT_LABEL = "Geospatial Files";
export const GEO_DEFAULT_UPDATE_HEADING = "Geospatial File(s)";

/** Only these file types can be processed as GIS data, so the config cannot change them. */
export const GEO_ACCEPTED_FILE_TYPES = ["shp", "zip"];

export type GeoUploadLayout = {
  /** Title above the upload section. */
  title: string;
  /** Section heading shown as typed. Without a saved label the generic "Upload {label}" heading is used. */
  heading?: string;
  /** Label of the section, used as the table header when none is set. */
  label: string;
  /** Header of the documents table. */
  tableHeader?: string;
  /** Helper text replacing the built-in "Must contain shape files" text. */
  description?: string;
  /** Heading above the documents table in update mode. */
  updateHeading: string;
  /** Rich text shown above the title, replacing the built-in guidelines. Undefined when none is saved. */
  intro?: string;
};

const clean = (value?: string | null) => value?.trim() || undefined;

/**
 * Presentation of the Geospatial upload, read from the item type's upload configuration.
 *
 * Only text comes from the config: the title and introduction, and the label, table header and
 * description of the first main section. The folder (`geospatial`), the accepted file types (shp, zip), the 20 MB limit
 * and the GIS processing stay in the application. Anything not saved falls back to the built-in text.
 */
export const getGeoUploadLayout = (
  config: UploadConfig | null | undefined,
): GeoUploadLayout => {
  const section = config?.sections?.find((item) => item.role === "main");
  const label = clean(section?.label);
  return {
    title: clean(config?.title) ?? GEO_DEFAULT_TITLE,
    heading: label,
    label: label ?? GEO_DEFAULT_LABEL,
    tableHeader: clean(section?.table_header),
    description: clean(section?.description),
    updateHeading: label ?? GEO_DEFAULT_UPDATE_HEADING,
    intro: isBlankRichText(config?.intro) ? undefined : config?.intro,
  };
};
