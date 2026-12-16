import { createFileRoute } from "@tanstack/react-router";
import { OtherReportsPage } from "@/components/App/Projects/ReportDetail/OtherReportsPage";

export const Route = createFileRoute(
  "/proponent/_proponentLayout/projects/$projectId/_projectLayout/other-reports/",
)({
  component: Page,
});

function Page() {
  const { projectId } = Route.useParams();
  return <OtherReportsPage projectId={Number(projectId)} />;
}
