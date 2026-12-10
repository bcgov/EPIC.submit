import { describe, expect, it } from "vitest";
import { UploadConfig } from "@/models/PackageTypeAdmin";
import {
  GEO_ACCEPTED_FILE_TYPES,
  GEO_DEFAULT_LABEL,
  GEO_DEFAULT_TITLE,
  GEO_DEFAULT_UPDATE_HEADING,
  getGeoUploadLayout,
} from "./geoUploadLayout";

const config: UploadConfig = {
  title: "Spatial Data Upload",
  sections: [
    {
      role: "main",
      label: "Upload Spatial Files",
      folder: "geospatial",
      table_header: "Spatial Files",
      description: "Upload a zipped shapefile.\nInclude every part.",
      accepted_file_types: ["pdf"],
      max_file_size_mb: 400,
    },
  ],
};

describe("getGeoUploadLayout without a config", () => {
  it.each([null, undefined])("uses the built-in text for %s", (empty) => {
    expect(getGeoUploadLayout(empty)).toEqual({
      title: GEO_DEFAULT_TITLE,
      heading: undefined,
      label: GEO_DEFAULT_LABEL,
      tableHeader: undefined,
      description: undefined,
      updateHeading: GEO_DEFAULT_UPDATE_HEADING,
    });
  });

  it("keeps the built-in text for a config without sections", () => {
    expect(getGeoUploadLayout({ sections: [] }).label).toBe("Geospatial Files");
  });

  it("uses the built-in text for a config with only a supporting section", () => {
    const layout = getGeoUploadLayout({
      sections: [{ role: "supporting", label: "Extras", folder: "extras" }],
    });

    expect(layout.label).toBe("Geospatial Files");
    expect(layout.heading).toBeUndefined();
  });
});

describe("getGeoUploadLayout with a config", () => {
  const layout = getGeoUploadLayout(config);

  it("uses the configured title", () => {
    expect(layout.title).toBe("Spatial Data Upload");
  });

  it("shows the configured label as typed, as heading, label and update heading", () => {
    expect(layout.heading).toBe("Upload Spatial Files");
    expect(layout.label).toBe("Upload Spatial Files");
    expect(layout.updateHeading).toBe("Upload Spatial Files");
  });

  it("uses the configured table header and description, keeping line breaks", () => {
    expect(layout.tableHeader).toBe("Spatial Files");
    expect(layout.description).toBe("Upload a zipped shapefile.\nInclude every part.");
  });

  it("falls back to the built-in title when the config has none", () => {
    expect(getGeoUploadLayout({ sections: config.sections }).title).toBe(GEO_DEFAULT_TITLE);
  });

  it("ignores blank text", () => {
    const blank = getGeoUploadLayout({
      title: "  ",
      sections: [{ role: "main", label: "  ", folder: "geospatial", description: " " }],
    });

    expect(blank.title).toBe(GEO_DEFAULT_TITLE);
    expect(blank.label).toBe(GEO_DEFAULT_LABEL);
    expect(blank.description).toBeUndefined();
  });

  it("uses the first main section", () => {
    const many = getGeoUploadLayout({
      sections: [
        { role: "supporting", label: "Support", folder: "support" },
        { role: "main", label: "First main", folder: "geospatial" },
        { role: "main", label: "Second main", folder: "other" },
      ],
    });

    expect(many.label).toBe("First main");
  });

  it("does not expose file types or size, which stay fixed for GIS processing", () => {
    expect(layout).not.toHaveProperty("acceptedFileTypes");
    expect(layout).not.toHaveProperty("maxFileSizeMb");
    expect(GEO_ACCEPTED_FILE_TYPES).toEqual(["shp", "zip"]);
  });

  it("has no introduction when none is saved", () => {
    expect(layout.intro).toBeUndefined();
  });

  it("uses the saved introduction", () => {
    const intro = '<p>Review the <a href="https://example.com/gis.pdf">guideline</a>.</p>';

    expect(getGeoUploadLayout({ ...config, intro }).intro).toBe(intro);
  });

  it("ignores an introduction that is only an empty paragraph", () => {
    expect(getGeoUploadLayout({ ...config, intro: "<p><br></p>" }).intro).toBeUndefined();
  });
});