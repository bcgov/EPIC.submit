import { Box, Divider, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { ProjectStatus } from "@/components/Shared/ProjectStatus";
import { isPostDecisionStatus, PROJECT_STATUS } from "@/components/Shared/ProjectStatus/constants";
import { EligibilityEntry } from "@/store/proponentStore";

export const EligibilityEntryCard = ({ entry }: { entry: EligibilityEntry }) => {
  const postDecision = !entry.current_phase || isPostDecisionStatus(entry.current_phase);

  return (
    <Box
      sx={{
        width: 530,
        maxWidth: "100%",
        minHeight: 362,
        boxSizing: "border-box",
        border: `2px solid ${BCDesignTokens.themePrimaryGold}`,
        borderRadius: BCDesignTokens.layoutBorderRadiusLarge,
        overflow: "hidden",
        boxShadow: "0 0.6px 1.8px rgba(0, 0, 0, 0.10), 0 3.2px 7.2px rgba(0, 0, 0, 0.13)",
      }}
    >
      <Typography
        variant="h6"
        sx={{ px: 3, py: 1.5, bgcolor: BCDesignTokens.themeBlue100, color: "white", fontWeight: 700, lineHeight: "30px" }}
      >
        {entry.project_name}
      </Typography>
      <Box sx={{ px: 1.5, pt: 4.5, pb: 1.5 }}>
        <Box sx={{ minHeight: 256, boxShadow: "0 0 6px 1px rgba(0, 0, 0, 0.10)" }}>
          <Box sx={{ p: 1.5, minHeight: 116, boxSizing: "border-box" }}>
            <Typography variant="h4" sx={{ fontSize: 24, lineHeight: "32px", fontWeight: 700, letterSpacing: "-0.6px", color: "#38598a" }}>
              {postDecision ? (
                <>Management Plans &amp; Related Documents<br />Reports &amp; Recurring Submissions</>
              ) : "Environmental Assessment"}
            </Typography>
            {postDecision && <ProjectStatus status={PROJECT_STATUS.POST_DECISION} />}
          </Box>
          <Divider />
          <Typography variant="body1" sx={{ px: 1.5, py: 2, fontSize: 16, lineHeight: "22px", letterSpacing: "-0.32px" }}>
            {postDecision
              ? "You will be able to submit Management Plans, Independent Environmental Monitor Terms of Engagement, Reports and other Recurring Submissions such as Project Notifications and Compliance Self-Reports for this Project."
              : "You will be able to submit all documents relevant to your Environmental Assessment, such as Initial Project Description and Engagement Plan, Detailed Project Description, and any other documents and GIS files."}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};
