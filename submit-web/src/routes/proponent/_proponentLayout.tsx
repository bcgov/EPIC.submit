import { CatchBoundary } from "@/components/Shared/CatchBoundary";
import { useIsMobile } from "@/hooks/common";
import { USER_TYPE } from "@/models/User";
import { useAccount } from "@/store/accountStore";
import { Box } from "@mui/material";
import {
  createFileRoute,
  Outlet,
  redirect,
  useNavigate,
} from "@tanstack/react-router";
import { TermsOfServiceProvider } from "@/components/Shared/TermsOfService";
import { PageLoader } from "@/components/Shared/PageLoader";
import BreadcrumbNav from "@/components/Shared/Layouts/SideNav/BreadcrumbNav";
import SideNavBar from "@/components/Shared/Layouts/SideNav/SideNavBar";

export const Route = createFileRoute("/proponent/_proponentLayout")({
  component: ProponentLayout,
  beforeLoad: ({ context: { authentication, account } }) => {
    if (!authentication.isLoading && !authentication?.isAuthenticated) {
      return redirect({
        to: "/login",
        search: {
          path: window.location.pathname,
        },
      });
    }

    if (!account.isLoading) {
      if (!account.userId) {
        return redirect({
          to: "/error",
        });
      }
      if (account.userType !== USER_TYPE.PROPONENT) {
        return redirect({
          to: "/unauthorized",
        });
      }
    }
  },
});

function ProponentLayout() {
  const isMobile = useIsMobile();
  const account = useAccount();
  const navigate = useNavigate();

  if (account.isLoading) {
    return <PageLoader />;
  }

  return (
    <CatchBoundary
      getResetKey={() => "reset"}
      onCatch={() => navigate({ to: "/error" })}
    >
      <div>
        <TermsOfServiceProvider>
          <BreadcrumbNav />
          <Box
            sx={{
              flexDirection: "row",
              display: "flex"
            }}>
            {!isMobile && <SideNavBar />}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Outlet />
            </Box>
          </Box>
        </TermsOfServiceProvider>
      </div>
    </CatchBoundary>
  );
}
