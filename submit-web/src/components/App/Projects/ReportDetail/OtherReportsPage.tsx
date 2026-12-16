import { BCDesignTokens } from "epic.theme";
import { LoadingButton as Button } from "@/components/Shared/LoadingButton";
import AddIcon from "@mui/icons-material/Add";
import { Box, Grid } from "@mui/material";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import PermissionsGate from "@/components/Shared/PermissionGate";
import { EAO_REPORT_UPLOAD_SCOPES } from "@/components/Shared/PermissionGate/utils";
import { useNavigate } from "@tanstack/react-router";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import BarTitle from "@/components/Shared/Text/BarTitle";
import { SubmissionTitle } from "@/components/App/Submission/SubmissionTitle";
import { PROJECT_STATUS } from "@/components/Shared/ProjectStatus/constants";
import { getOrCreateCurrentUser } from "@/hooks/api/useAccounts";
import { getAccountProjectQueryOptions } from "@/hooks/api/useProjects";
import { SubmissionPackage } from "@/models/Package";
import { submitRequest } from "@/utils/axiosUtils";
import { OtherReportsDetail } from "./OtherReportsDetail";
import { OtherReportUpload } from "./upload/OtherReportUpload";

export const OTHER_REPORTS_TITLE = "Other Reports & Recurring Submissions";

export function OtherReportsPage({
  projectId,
  staff = false,
  upload = false,
}: {
  projectId: number;
  staff?: boolean;
  upload?: boolean;
}) {
  const navigate = useNavigate();
  const { data: project } = useSuspenseQuery(
    getAccountProjectQueryOptions(projectId),
  );
  const { data } = useSuspenseQuery({
    queryKey: ["other-reports", projectId, staff],
    queryFn: () =>
      submitRequest<{ package: SubmissionPackage | null }>({
        url: `/packages/account-projects/${projectId}/other-reports`,
      }),
  });
  const { data: user } = useQuery({
    queryKey: ["current-user"],
    queryFn: getOrCreateCurrentUser,
    enabled: upload && !staff,
    staleTime: Infinity,
  });
  const params = { projectId: String(projectId) };
  const detailRoute = staff
    ? "/staff/projects/$projectId/other-reports"
    : "/proponent/projects/$projectId/other-reports";
  const uploadRoute = staff
    ? "/staff/projects/$projectId/other-reports/add-document"
    : "/proponent/projects/$projectId/other-reports/add-document";
  if (upload) {
    const form = (
      <OtherReportUpload
        staff={staff}
        accountProject={project}
        uploadedByName={staff ? "EAO" : (user?.account_user?.full_name ?? "")}
        onClose={(replace) => navigate({ to: detailRoute, params, replace })}
      />
    );
    return staff ? (
      <PermissionsGate
        scopes={EAO_REPORT_UPLOAD_SCOPES}
        RenderError={() => <p>Report upload access is required.</p>}
      >
        {form}
      </PermissionsGate>
    ) : (
      form
    );
  }
  const add = (
    <Button
      startIcon={<AddIcon />}
      onClick={() => navigate({ to: uploadRoute, params })}
    >
      Add Document
    </Button>
  );
  return (
    <PageGrid>
      <Grid size={12}>
        <ContentBox
          mainLabel={project.project.name}
          topLabel={project.project.proponent?.name}
          bottomLabel={
            project.project.ea_certificate
              ? `EAC # ${project.project.ea_certificate}`
              : ""
          }
        >
          <Box
            sx={{
              padding: BCDesignTokens.layoutPaddingMedium,
              display: "flex",
              flexDirection: "column",
              borderRadius: "4px",
              border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
              gap: BCDesignTokens.layoutPaddingSmall,
            }}
          >
            <SubmissionTitle
              sx={{ pb: BCDesignTokens.layoutPaddingSmall }}
              customTitle="Reports & Recurring Submissions"
              customStatus={PROJECT_STATUS.POST_DECISION}
            />
            <Box
              sx={{
                pt: BCDesignTokens.layoutPaddingSmall,
                pb: BCDesignTokens.layoutPaddingMedium,
                px: BCDesignTokens.layoutPaddingMedium,
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: BCDesignTokens.layoutPaddingMedium,
                borderRadius: "4px",
                border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  width: "100%",

                  justifyContent: "space-between",
                }}
              >
                <BarTitle title={OTHER_REPORTS_TITLE} />
                {staff ? (
                  <PermissionsGate scopes={EAO_REPORT_UPLOAD_SCOPES}>
                    {add}
                  </PermissionsGate>
                ) : (
                  add
                )}
              </Box>
              <Box sx={{ width: "100%" }}>
                <OtherReportsDetail
                  reportPackage={data.package}
                  staff={staff}
                  destinations={project.packages}
                />
              </Box>
              <Button
                color="secondary"
                onClick={() =>
                  navigate({
                    to: staff ? "/staff/projects" : "/proponent/projects",
                  })
                }
              >
                Save &amp; Close
              </Button>
            </Box>
          </Box>
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}
