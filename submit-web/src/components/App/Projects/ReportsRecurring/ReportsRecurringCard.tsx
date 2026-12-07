import { Box, Chip, Collapse, Typography } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { useState } from "react";
import { SubmissionPackage } from "@/models/Package";
import { SubmissionTitle } from "@/components/App/Submission/SubmissionTitle";
import { PROJECT_STATUS } from "@/components/Shared/ProjectStatus/constants";
import { ALL_PHASES, REPORTS_EMPTY_STATE_MESSAGE } from "./constants";
import { groupReportsByPhase, buildGroupCountAriaLabel } from "./reportsGrouping";
import { ReportsTable } from "./ReportsTable";
import { ReportsAudience } from "./reportStatus";
import { GroupHeader } from "../GroupHeader";
import { ResponsibilityStatement } from "../ResponsibilityStatement";
import { SortToggle } from "../SortToggle";
import { SortMode } from "../sortRows";
import { CardInnerBox } from "@/components/App/Projects/ProjectSubmissionsCard";
import {
  useIsPhaseExpanded,
  useReportPhaseExpansionStore,
} from "./reportPhaseExpansionStore";

type ReportsRecurringCardProps = {
  projectId: number;
  reportPackages: SubmissionPackage[];
  audience?: ReportsAudience;
};

const AllPhasesHeader = ({ count }: { count: number }) => (
  <Box
    aria-label={buildGroupCountAriaLabel(ALL_PHASES, count)}
    sx={{
      display: "flex",
      alignItems: "center",
      gap: 1,
      backgroundColor: BCDesignTokens.themeGold10,
      borderBottom: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
      padding: `${BCDesignTokens.layoutPaddingSmall} ${BCDesignTokens.layoutPaddingMedium}`
    }}>
    <Typography variant="body2" sx={{ fontWeight: 600 }}>
      {ALL_PHASES}
    </Typography>
    <Chip
      label={count}
      size="small"
      sx={{
        backgroundColor: BCDesignTokens.themeBlue20,
        border: `1px solid ${BCDesignTokens.themePrimaryBlue}`,
        borderRadius: "10px",
        fontWeight: 600,
        height: "22px",
      }}
    />
  </Box>
);

const CollapsiblePhaseGroup = ({
  projectId,
  phase,
  reportPackages,
  audience,
}: {
  projectId: number;
  phase: string;
  reportPackages: SubmissionPackage[];
  audience: ReportsAudience;
}) => {
  const expanded = useIsPhaseExpanded(projectId, phase);
  const togglePhase = useReportPhaseExpansionStore((state) => state.togglePhase);
  return (
    <>
      <GroupHeader
        label={phase}
        ariaLabel={buildGroupCountAriaLabel(phase, reportPackages.length)}
        count={reportPackages.length}
        expanded={expanded}
        onToggle={() => togglePhase(projectId, phase)}
      />
      <Collapse in={expanded}>
        <CardInnerBox sx={{ height: "100%", p: 0 }}>
          <ReportsTable reportPackages={reportPackages} audience={audience} />
        </CardInnerBox>
      </Collapse>
    </>
  );
};

/**
 * Read-only "Reports & Recurring Submissions" section. Lists synced report
 * obligations grouped by phase: "All Phases" is always expanded and not
 * collapsible; other phases are collapsed by default behind accessible toggles,
 * and each project remembers which of them the user expanded.
 */
export const ReportsRecurringCard = ({
  projectId,
  reportPackages,
  audience = "proponent",
}: ReportsRecurringCardProps) => {
  const [sort, setSort] = useState<SortMode>("condition");
  const groups = groupReportsByPhase(reportPackages, sort);
  const hasObligations = groups.length > 0;

  return (
    <Box
      data-testid="reports-recurring-card"
      sx={{
        borderRadius: "4px",
        boxShadow: "0px 2px 6px rgba(0, 0, 0, 0.2)",
        mb: 1,
        p: 2,
        pt: 0,
      }}
    >
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          pt: BCDesignTokens.layoutPaddingMedium,
        }}>
        <SubmissionTitle
          customTitle="Reports & Recurring Submissions"
          customStatus={PROJECT_STATUS.POST_DECISION}
        />
      </Box>
      <Box sx={{ mt: 1, pb: BCDesignTokens.layoutPaddingLarge }}>
        <ResponsibilityStatement items="report and recurring submission" />
      </Box>

      {!hasObligations && (
        <Typography variant="body2" sx={{ py: 2 }}>
          {REPORTS_EMPTY_STATE_MESSAGE}
        </Typography>
      )}

      {hasObligations && (
        <Box sx={{
          height: "100%"
        }}>
          <SortToggle
            ariaLabel="Sort reports and notifications by"
            dateLabel="Last Submitted"
            value={sort}
            onChange={setSort}
          />
          {groups.map((group) =>
            group.isAlwaysExpanded ? (
              <Box key={group.phase}>
                <AllPhasesHeader count={group.packages.length} />
                <CardInnerBox sx={{ height: "100%", p: 0 }}>
                  <ReportsTable reportPackages={group.packages} audience={audience} />
                </CardInnerBox>
              </Box>
            ) : (
              <CollapsiblePhaseGroup
                key={group.phase}
                projectId={projectId}
                phase={group.phase}
                reportPackages={group.packages}
                audience={audience}
              />
            ),
          )}
        </Box>
      )}
    </Box>
  );
};

export default ReportsRecurringCard;
