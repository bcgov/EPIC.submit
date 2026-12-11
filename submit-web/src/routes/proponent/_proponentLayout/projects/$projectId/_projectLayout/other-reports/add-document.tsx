import { createFileRoute } from "@tanstack/react-router";
import { OtherReportsPage } from "@/components/App/Projects/ReportDetail/OtherReportsPage";

export const Route = createFileRoute("/proponent/_proponentLayout/projects/$projectId/_projectLayout/other-reports/add-document")({
  component: Page,
  head: () => ({ meta: [{ title: "Add Document" }] }),
});

function Page() {
  const { projectId } = Route.useParams();
  return <OtherReportsPage projectId={Number(projectId)} upload />;
}
