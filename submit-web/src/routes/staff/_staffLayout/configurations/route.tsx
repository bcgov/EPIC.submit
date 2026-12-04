import { ConfigurationTabs } from "@/components/App/Configurations/ConfigurationTabs";
import { EPIC_SUBMIT_ROLE } from "@/models/Role";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

// Every configuration screen is restricted to users with full_access. The guard lives on this
// layout route so that all child routes inherit it.
export const Route = createFileRoute("/staff/_staffLayout/configurations")({
  component: ConfigurationsLayout,
  beforeLoad: ({ context: { account } }) => {
    if (!account.isLoading) {
      if (!account?.roles?.includes(EPIC_SUBMIT_ROLE.full_access)) {
        return redirect({ to: "/unauthorized" });
      }
    }
  },
});

function ConfigurationsLayout() {
  return (
    <>
      <ConfigurationTabs />
      <Outlet />
    </>
  );
}
