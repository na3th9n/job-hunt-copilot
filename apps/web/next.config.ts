import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";
import path from "node:path";

// Local dev: read the single git-ignored .env.local at the repo root.
// On Vercel there is no such file, and env vars come from the dashboard.
loadEnvConfig(path.resolve(__dirname, "../.."));

const nextConfig: NextConfig = {
  // Cache Components is off for M1: every page reads the session. Revisit in M2 (see DECISIONS D11).
  cacheComponents: false,
  // The e2e tests build into a separate folder so they never clobber a dev build.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  transpilePackages: ["@jhc/core", "@jhc/shared"],
  turbopack: {
    root: path.resolve(__dirname, "../.."),
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
