import { Link, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { AppConfig } from "@/utils/config";

/**
 * Reminds the certificate holder that the list in this section may be
 * incomplete and that reporting a missing item to the EAO is on them.
 * Shown to every role, whatever the section's data state.
 */
export function ResponsibilityStatement({ items }: { items: string }) {
  const email = AppConfig.supportMpEmail;
  return (
    <Typography
      variant="body2"
      data-testid="responsibility-statement"
      sx={{ color: "text.secondary" }}
    >
      You are responsible for making sure every {items} your certificate
      requires is listed here. If one is missing, contact the EAO at{" "}
      <Link
        href={`mailto:${email}`}
        underline="always"
        sx={{
          color: BCDesignTokens.typographyColorLink,
          overflowWrap: "anywhere",
        }}
      >
        {email}
      </Link>
      .
    </Typography>
  );
}
