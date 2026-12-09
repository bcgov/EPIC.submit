import { CatchBoundary as RouterCatchBoundary } from "@tanstack/react-router";
import type { ComponentType } from "react";

// @tanstack/react-router >=1.170 ships .d.ts built against React 19 types, whose render()
// return type (bigint / Promise nodes) is not a valid React 18 ReactNode, so TS rejects it as JSX.
// Runtime is unchanged; this only re-types it. Delete and import from the router on React 19.
export const CatchBoundary = RouterCatchBoundary as unknown as ComponentType<
  InstanceType<typeof RouterCatchBoundary>["props"]
>;
