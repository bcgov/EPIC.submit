import { createFileRoute, Outlet } from "@tanstack/react-router";
import { OTHER_REPORTS_TITLE } from "@/components/App/Projects/ReportDetail/OtherReportsPage";
export const Route = createFileRoute(
  "/proponent/_proponentLayout/projects/$projectId/_projectLayout/other-reports",
)({
  component: Outlet,
  head: ({ params }) => ({
    meta: [
      {
        title: OTHER_REPORTS_TITLE,
        path: `/proponent/projects/${params.projectId}/other-reports`,
      },
    ],
  }),
});
