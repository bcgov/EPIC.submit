import { LinearProgress, Typography, Link as MuiLink } from "@mui/material";
import { BCDesignTokens } from "epic.theme";

type DocumentLinkProps = {
  name: string | React.ReactNode;
  loading: boolean;
  onClick?: () => void;
  disabled?: boolean;
};
export const DocumentLink = ({
  name,
  loading,
  onClick = () => {},
  disabled = false,
}: DocumentLinkProps) => {
  if (loading) {
    return (
      <Typography
        variant="body2"
        component="span"
        sx={{
          mx: 0.5,
          color: BCDesignTokens.iconsColorLink
        }}>Preparing your file..
                <LinearProgress sx={{ width: "250px" }} />
      </Typography>
    );
  }
  if (disabled) {
    return (
      <Typography
        component="span"
        sx={{
          color: "text.disabled",
          cursor: "default"
        }}>
        {name}
      </Typography>
    );
  }
  return (
    <MuiLink
      component="button"
      type="button"
      onClick={onClick}
      sx={{ textAlign: "left", verticalAlign: "baseline", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}
    >
      {name}
    </MuiLink>
  );
};
