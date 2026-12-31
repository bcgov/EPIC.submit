import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { AccountProject } from "@/models/Project";
import { REPORT_RELATED_TYPES } from "@/models/Package";
import { USER_TYPE } from "@/models/User";
import { useAccount } from "@/store/accountStore";
import { useNavigate } from "@tanstack/react-router";
import { ProjectSubmissionsCard } from "./ProjectSubmissionsCard";
import { ManagementPlansCard } from "./ManagementPlans/ManagementPlansCard";
import { ReportsRecurringCard } from "./ReportsRecurring/ReportsRecurringCard";
import {
  canViewReportsSection,
  checkIfMPT,
} from "@/components/Shared/PermissionGate/utils";
import { isPostDecisionStatus } from "@/components/Shared/ProjectStatus/constants";
import { useMemo } from "react";
import { groupWorkPackagesByPhase, hasArchivedBeforePhase } from "./workPhaseCards";

type ProjectParam = {
  accountProject: AccountProject;
};

export const Project = ({ accountProject }: ProjectParam) => {
  const navigate = useNavigate();
  const { userType, userManagementRoles, roles } = useAccount();

  const is_proponent = useMemo(
    () => userType === USER_TYPE.PROPONENT,
    [userType],
  );
  const { name, ea_certificate } = accountProject.project;
  const hasAccountProjectWorks =
    (accountProject.account_project_works?.length ?? 0) > 0;

  const reportPackages = useMemo(
    () =>
      accountProject.packages.filter((pkg) =>
        REPORT_RELATED_TYPES.includes(pkg.type.name),
      ),
    [accountProject.packages],
  );
  // The Reports & Recurring Submissions section is only relevant once a
  // project reaches Post-Decision; report obligations do not exist before a
  // certificate is issued. A project is treated as Post-Decision when any of
  // its associated works is in a Post-Decision phase, or (fallback) the
  // project already has approved conditions.
  const isPostDecision = useMemo(() => {
    const worksPostDecision = (accountProject.account_project_works ?? []).some(
      (apw) => isPostDecisionStatus(apw.work.current_phase?.name),
    );
    return worksPostDecision || !!accountProject.project.has_approved_condition;
  }, [
    accountProject.account_project_works,
    accountProject.project.has_approved_condition,
  ]);

  // Regulated Party: gated by account-management role. EAO/staff: shown
  // whenever the project has report obligations that survived the backend
  // access filter (mirrors the Management Plans section's presence check).
  // In all cases the section only appears for Post-Decision projects.
  const showReportsSection = accountProject.can_view_other_reports ||
    isPostDecision &&
    (is_proponent
      ? canViewReportsSection(userManagementRoles)
      : reportPackages.length > 0);

  const handleNewSubmission = (workId?: number) => {
    navigate({
      to: `/proponent/projects/${accountProject.id}/new-submission`,
      search: { workId },
    });
  };

  return (
    <ContentBox
      data-testid={`project-${accountProject.id}`}
      mainLabel={name}
      topLabel={accountProject.project.proponent?.name || ""}
      bottomLabel={ea_certificate ? `EAC # ${ea_certificate}` : ""}
    >
      {hasAccountProjectWorks &&
        accountProject.account_project_works &&
        accountProject.account_project_works.map((accountProjectWork) => {
          const workPackages = accountProject.packages.filter(
            (pkg) => pkg.account_project_work?.id === accountProjectWork.id,
          );
          return groupWorkPackagesByPhase(
            accountProjectWork.work,
            workPackages,
          ).map((card) => (
            <ProjectSubmissionsCard
              key={`${accountProjectWork.id}-${card.key}`}
              title={accountProjectWork.work.title || ""}
              status={card.status}
              workId={accountProjectWork.id}
              awaitingPhaseName={
                card.isCurrent
                  ? accountProjectWork.work.awaiting_phase_name
                  : undefined
              }
              hasArchivedPackages={hasArchivedBeforePhase(
                card,
                accountProjectWork.archived_phase_sort_orders,
              )}
              hideNewSubmission={!card.isCurrent}
              noSubmissionsOpen={card.noSubmissionsOpen}
              packages={card.packages}
              onNewSubmission={handleNewSubmission}
            />
          ));
        })}
      {accountProject.project.has_approved_condition &&
        (is_proponent || checkIfMPT(roles)) && (
          <ManagementPlansCard
            accountProjectId={accountProject.id}
            searchGroups={accountProject.management_plan_groups}
          />
        )}
      {showReportsSection && (
        <ReportsRecurringCard
          projectId={accountProject.project.id}
          showOtherReportsRow={accountProject.show_other_reports_row}
          otherReportsProjectId={accountProject.can_view_other_reports ? accountProject.id : undefined}
          reportPackages={reportPackages}
          audience={is_proponent ? "proponent" : "staff"}
        />
      )}
    </ContentBox>
  );
};
