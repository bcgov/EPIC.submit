import { createFileRoute } from "@tanstack/react-router";
import { OtherReportsPage, OTHER_REPORTS_TITLE } from "@/components/App/Projects/ReportDetail/OtherReportsPage";

export const Route = createFileRoute("/proponent/_proponentLayout/projects/$projectId/_projectLayout/other-reports/")({
  component: Page,
  head: () => ({ meta: [{ title: OTHER_REPORTS_TITLE }] }),
});

function Page() {
  const { projectId } = Route.useParams();
  return <OtherReportsPage projectId={Number(projectId)}  />;
}
