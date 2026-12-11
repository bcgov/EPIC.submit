import { Box, Button, Grid } from "@mui/material";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { PageGrid } from "@/components/Shared/PageGrid";
import BarTitle from "@/components/Shared/Text/BarTitle";
import { SubmissionTitle } from "@/components/App/Submission/SubmissionTitle";
import { PROJECT_STATUS } from "@/components/Shared/ProjectStatus/constants";
import { getOrCreateCurrentUser } from "@/hooks/api/useAccounts";
import {
  getAccountProjectQueryOptions,
} from "@/hooks/api/useProjects";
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
    enabled: upload,
    staleTime: Infinity,
  });
  const params = { projectId: String(projectId) };
  if (upload)
    return (
      <OtherReportUpload
        accountProject={project}
        uploadedByName={user?.account_user?.full_name ?? ""}
        onClose={(replace) =>
          navigate({
            to: "/proponent/projects/$projectId/other-reports",
            params,
            replace,
          })
        }
      />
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
          <Box sx={{ p: 2, display: "grid", gap: 2 }}>
            <SubmissionTitle
              customTitle="Reports & Recurring Submissions"
              customStatus={PROJECT_STATUS.POST_DECISION}
            />
            <Box sx={{ display: "flex", justifyContent: "space-between" }}>
              <BarTitle title={OTHER_REPORTS_TITLE} />
              {!staff && (
                <Link
                  to="/proponent/projects/$projectId/other-reports/add-document"
                  params={params}
                >
                  + Add Document
                </Link>
              )}
            </Box>
            <OtherReportsDetail reportPackage={data.package} staff={staff} />
            <Button
              sx={{ justifySelf: "start" }}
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
