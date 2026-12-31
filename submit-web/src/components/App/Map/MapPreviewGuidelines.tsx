import { Link, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { geoDocURL } from "@/components/App/SubmissionItem/GeoSpatialInformation/constants";

/**
 * Guidance shown in the map preview when a geospatial file fails validation. It belongs to the
 * preview, not to the upload page, so it does not come from the upload configuration.
 */
export const MapPreviewGuidelines = () => (
  <Typography variant="body2">
    Please review the EAO’s{" "}
    <Link
      href={geoDocURL}
      underline="always"
      sx={{ color: BCDesignTokens.themeBlue100 }}
      target="_blank"
      rel="noopener noreferrer"
    >
      Spatial Data Submission Guideline
    </Link>{" "}
    (PDF, 5.1MB) to understand GIS files requirements. Please review this document and re-upload.
  </Typography>
);
