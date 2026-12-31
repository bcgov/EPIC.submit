import { Box, Tab, Tabs } from "@mui/material";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { ConfigurationTab, TAB_PATHS, getActiveTab } from "./configurationTabsUtils";

export const ConfigurationTabs = () => {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <Box
      sx={{
        px: 3,
        pt: 2,
        borderBottom: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
      }}
    >
      <Tabs
        value={getActiveTab(pathname)}
        onChange={(_, tab: ConfigurationTab) => navigate({ to: TAB_PATHS[tab] })}
        aria-label="Configuration sections"
      >
        <Tab value="banner" label="Banner" />
        <Tab value="package-types" label="Package Types" />
        <Tab value="item-types" label="Item Types" />
        <Tab value="phases" label="Phases" />
      </Tabs>
    </Box>
  );
};
