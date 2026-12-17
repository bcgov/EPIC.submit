import { Link, Typography } from "@mui/material";
import WarningBox from "@/components/Shared/Layouts/WarningBox";

type NotApprovedBannerProps = {
  contactEmail: string;
  packageTypeName: string;
  nextVersion: number;
  /** The decision the package did not get; defaults to "approved". */
  decision?: "approved" | "accepted";
};

export const NotApprovedBanner = ({
  contactEmail,
  packageTypeName,
  nextVersion,
  decision = "approved",
}: NotApprovedBannerProps) => {
  return (
    <WarningBox>
      <Typography variant="body1">
        Your {packageTypeName} has not been {decision}. To submit a new{" "}
        {packageTypeName} package, select Package {nextVersion} above, upload
        your documents, and click the &quot;Submit to EAO&quot; button.
      </Typography>
      <Typography variant="body1" sx={{
        mt: "20px"
      }}>
        If you have any questions, please contact the EAO at{" "}
        <Link href={`mailto:${contactEmail}`}>{contactEmail}</Link>
      </Typography>
    </WarningBox>
  );
};
