import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Collapse,
  Typography,
} from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { ReactNode, useId, useState } from "react";
import { SubmissionTitle } from "@/components/App/Submission/SubmissionTitle";
import { PROJECT_STATUS } from "@/components/Shared/ProjectStatus/constants";
import { useManagementPlans } from "@/hooks/api/useManagementPlans";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEY } from "@/hooks/api/constants";
import { ManagementPlanGroup, managementPlansTitle } from "@/models/ManagementPlan";
import { canCreateProjectPackage } from "@/components/Shared/PermissionGate/utils";
import { USER_TYPE } from "@/models/User";
import { useAccount } from "@/store/accountStore";
import { CountBadge } from "../CountBadge";
import { GroupHeader } from "../GroupHeader";
import ProjectTable from "../ProjectTable";
import { NotStartedTable } from "./NotStartedTable";
import { ResponsibilityStatement } from "../ResponsibilityStatement";
import { SortToggle } from "../SortToggle";
import { SortMode, sortRows } from "../sortRows";
import { SubmissionPackage } from "@/models/Package";

function PlanGroup({
  title,
  count,
  storageKey,
  initiallyOpen,
  children,
}: {
  title: string;
  count: number | null;
  storageKey: string;
  initiallyOpen: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(() => {
    const stored = localStorage.getItem(storageKey);
    return stored === null ? initiallyOpen : stored === "true";
  });

  const toggle = () => {
    localStorage.setItem(storageKey, String(!expanded));
    setExpanded(!expanded);
  };
  const countLabel =
    count === null
      ? "count unavailable"
      : `${count} ${count === 1 ? "plan" : "plans"}`;
  return (
    <>
      <GroupHeader
        label={title}
        ariaLabel={`${title}, ${countLabel}`}
        count={count}
        expanded={expanded}
        controls={id}
        onToggle={toggle}
      />
      <Collapse id={id} in={expanded}>
        {children}
      </Collapse>
    </>
  );
}

export function ManagementPlansCard({
  accountProjectId,
  searchGroups,
}: {
  accountProjectId: number;
  searchGroups?: ManagementPlanGroup[];
}) {
  const { userType, userId, userManagementRoles } = useAccount();
  const client = useQueryClient();
  const plans = useManagementPlans(accountProjectId, !searchGroups);
  const groups = searchGroups ?? plans.data?.groups;
  const proponent = userType === USER_TYPE.PROPONENT;
  const canStart =
    proponent && canCreateProjectPackage(accountProjectId, userManagementRoles);
  const [sort, setSort] = useState<SortMode>("condition");
  const sortPlans = (packages: SubmissionPackage[]) =>
    sortRows(
      packages,
      sort,
      (pkg) => [pkg.meta?.main_condition?.condition_number, null],
      (pkg) => pkg.submitted_on,
    );
  const hasSubmissions = !!groups?.some(
    (group) => group.group !== "not_started" && group.rows.length > 0,
  );
  const preference = `management-plans:${userType}:${userId}:${accountProjectId}`;
  const retry = (
    <Button onClick={() => searchGroups
      ? client.invalidateQueries({ queryKey: [QUERY_KEY.ACCOUNT_PROJECTS] })
      : plans.refetch()}>
      Retry
    </Button>
  );

  return (
    <Box sx={{ borderRadius: 1, boxShadow: 1, mb: 1, p: 2 }}>
      <SubmissionTitle
        customTitle={managementPlansTitle}
        customStatus={PROJECT_STATUS.POST_DECISION}
      />
      {proponent && (
        <Typography sx={{ mt: 1 }}>
          Select a submission name below to open its submission package and
          submit your documents.
        </Typography>
      )}
      <Box sx={{ mt: 1 }}>
        <ResponsibilityStatement items="management plan" />
      </Box>
      <Box sx={{ mt: 2 }}>
        {!searchGroups && plans.isPending && (
          <CircularProgress size={24} aria-label="Loading management plans" />
        )}
        {!searchGroups && plans.isError && (
          <Alert severity="error" action={retry}>
            Could not load management plans.
          </Alert>
        )}
        {hasSubmissions && (
          <SortToggle
            ariaLabel="Sort management plans by"
            dateLabel="Submitted On"
            value={sort}
            onChange={setSort}
          />
        )}
        {groups?.map((group) => {
          const storageKey = `${preference}:${group.group}`;
          if (group.group === "not_started") {
            return (
              <PlanGroup
                key={storageKey}
                storageKey={storageKey}
                title="Not Started"
                count={group.count}
                initiallyOpen={proponent}
              >
                {group.rows === null ? (
                  <Alert severity="error" action={retry}>
                    {group.error}
                  </Alert>
                ) : (
                  <>
                    {group.warnings?.map((warning) => (
                      <Alert key={warning} severity="warning">
                        {warning}
                      </Alert>
                    ))}
                    <NotStartedTable
                      requirements={group.rows}
                      accountProjectId={accountProjectId}
                      isStaff={!proponent}
                      canStart={canStart}
                    />
                  </>
                )}
              </PlanGroup>
            );
          }
          const packages = sortPlans(group.rows);
          if (group.group === "active") {
            return (
              <Box key={group.group}>
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    bgcolor: BCDesignTokens.themeGold10,
                    px: 2,
                    py: 1,
                  }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    Active Submissions
                  </Typography>
                  <CountBadge count={packages.length} />
                </Box>
                <ProjectTable isManagementPlan submissionPackages={packages} />
              </Box>
            );
          }
          return (
            <PlanGroup
              key={storageKey}
              storageKey={storageKey}
              title="Review Completed by the EAO"
              count={packages.length}
              initiallyOpen={false}
            >
              <ProjectTable
                isManagementPlan
                headless
                submissionPackages={packages}
              />
            </PlanGroup>
          );
        })}
      </Box>
    </Box>
  );
}
