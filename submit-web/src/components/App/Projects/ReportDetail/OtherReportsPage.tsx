import AddIcon from "@mui/icons-material/Add";
import { Box, Button, Grid } from "@mui/material";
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
      variant="contained"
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
              p: 2,
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr)",
              gap: 2,
            }}
          >
            <SubmissionTitle
              customTitle="Reports & Recurring Submissions"
              customStatus={PROJECT_STATUS.POST_DECISION}
            />
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 1,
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
            <OtherReportsDetail
              reportPackage={data.package}
              staff={staff}
              destinations={project.packages}
            />
            <Button
              sx={{ justifySelf: "start" }}
              variant="outlined"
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
        </ContentBox>
      </Grid>
    </PageGrid>
  );
}
