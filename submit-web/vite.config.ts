import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import checker from "vite-plugin-checker";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    TanStackRouterVite({ routeFileIgnorePattern: "\\.(test|spec)\\.[tj]sx?$" }),
    react(),
    checker({
      // e.g. use TypeScript check
      typescript: true,
    }),
  ],
  resolve: {
    alias: {
      "@": "/src",
    },
  },
  // Keep ES2022+ syntax (e.g. native class fields) untranspiled. Added for maplibre-gl v5,
  // whose worker crashed on esbuild's __publicField() helpers; v6 loads its worker from
  // its own prebuilt .mjs (see MapPreviewModal), so this is now a safety net, not a fix.
  optimizeDeps: {
    // Pre-bundle with react-map-gl so MapPreviewModal's setWorkerUrl hits the same instance.
    include: ["maplibre-gl", "react-map-gl/maplibre"],
    esbuildOptions: {
      target: "esnext",
    },
  },
  build: {
    target: "esnext",
  },
});
