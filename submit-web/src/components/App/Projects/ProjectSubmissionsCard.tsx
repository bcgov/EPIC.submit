import ProjectTable from "@/components/App/Projects/ProjectTable";
import PermissionsGate from "@/components/Shared/PermissionGate";
import { SubmissionPackage } from "@/models/Package";
import { ACCOUNT_USER_PERMISSIONS } from "@/models/Role";
import { USER_TYPE } from "@/models/User";
import { useAccount } from "@/store/accountStore";
import AddIcon from "@mui/icons-material/Add";
import { Box, Button, styled } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { When } from "react-if";
import { SubmissionTitle } from "@/components/App/Submission/SubmissionTitle";
import { WorkPhaseBanners } from "./WorkPhaseBanners";

export const CardInnerBox = styled(Box)({
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "center",
  flexDirection: "column",
  height: "100%",
  padding: "0 12px",
});

type ProjectSubmissionsCardProps = {
  title: string;
  status: string;
  packages: SubmissionPackage[];
  workId?: number;
  /** Phase the work has not reached yet; shows the "not in <phase> yet" banner. */
  awaitingPhaseName?: string | null;
  /** True once previous-phase packages were archived; shows the Documents tab banner. */
  hasArchivedPackages?: boolean;
  onNewSubmission: (workId?: number) => void;
};

export const ProjectSubmissionsCard = ({
  title,
  status,
  packages,
  workId,
  awaitingPhaseName,
  hasArchivedPackages = false,
  onNewSubmission,
}: ProjectSubmissionsCardProps) => {
  const { userType } = useAccount();

  const activeSubmissionPackages = packages?.filter(
    (subPackage) => !subPackage.completed_on,
  );
  const pastSubmissionPackages = packages?.filter((subPackage) =>
    Boolean(subPackage.completed_on),
  );

  return (
    <Box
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
          pb: BCDesignTokens.layoutPaddingLarge,
        }}
      >
        <SubmissionTitle customTitle={title} customStatus={status} />
        <When condition={userType === USER_TYPE.PROPONENT}>
          <CardInnerBox>
            <PermissionsGate scopes={[ACCOUNT_USER_PERMISSIONS.CREATE_PACKAGE]}>
              <Button onClick={() => onNewSubmission(workId)}>
                <AddIcon sx={{ p: 0, mr: 0.5 }} />
                New Submission
              </Button>
            </PermissionsGate>
          </CardInnerBox>
        </When>
      </Box>
      <WorkPhaseBanners
        awaitingPhaseName={awaitingPhaseName}
        hasArchivedPackages={hasArchivedPackages}
        isStaff={userType === USER_TYPE.STAFF}
      />
      <Box
        sx={{
          height: "100%",
        }}
      >
        <CardInnerBox sx={{ height: "100%", p: 0 }}>
          <ProjectTable submissionPackages={activeSubmissionPackages} />
        </CardInnerBox>
        <When condition={pastSubmissionPackages.length > 0}>
          <CardInnerBox sx={{ height: "100%", p: 0 }}>
            <ProjectTable
              headless
              isManagementPlan={false}
              submissionPackages={pastSubmissionPackages}
            />
          </CardInnerBox>
        </When>
      </Box>
    </Box>
  );
};
