export const BANNER_PATH = "/staff/configurations";
export const PACKAGE_TYPES_PATH = "/staff/configurations/package-types";
export const ITEM_TYPES_PATH = "/staff/configurations/item-types";
export const PHASES_PATH = "/staff/configurations/phases";

export type ConfigurationTab = "banner" | "package-types" | "item-types" | "phases";

export const TAB_PATHS: Record<ConfigurationTab, string> = {
  banner: BANNER_PATH,
  "package-types": PACKAGE_TYPES_PATH,
  "item-types": ITEM_TYPES_PATH,
  phases: PHASES_PATH,
};

export const getActiveTab = (pathname: string): ConfigurationTab => {
  if (pathname.startsWith(PACKAGE_TYPES_PATH)) return "package-types";
  if (pathname.startsWith(ITEM_TYPES_PATH)) return "item-types";
  if (pathname.startsWith(PHASES_PATH)) return "phases";
  return "banner";
};
