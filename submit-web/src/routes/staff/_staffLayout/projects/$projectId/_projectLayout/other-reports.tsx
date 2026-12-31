import { createFileRoute, Outlet } from "@tanstack/react-router";
import { OTHER_REPORTS_TITLE } from "@/components/App/Projects/ReportDetail/OtherReportsPage";
export const Route = createFileRoute(
  "/staff/_staffLayout/projects/$projectId/_projectLayout/other-reports",
)({
  component: Outlet,
  head: ({ params }) => ({
    meta: [
      {
        title: OTHER_REPORTS_TITLE,
        path: `/staff/projects/${params.projectId}/other-reports`,
      },
    ],
  }),
});
