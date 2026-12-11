import type { NextConfig } from "next";
import { loadEnvConfig } from "@next/env";
import path from "node:path";

// Local dev: read the single git-ignored .env.local at the repo root.
// On Vercel there is no such file, and env vars come from the dashboard.
loadEnvConfig(path.resolve(__dirname, "../.."));

const nextConfig: NextConfig = {
  // Cache Components on (M2, DECISIONS D11): each page's frame (sidebar, title,
  // loading skeleton) is pre-built and shown instantly; signed-in data streams in.
  cacheComponents: true,
  partialPrefetching: true,
  // The e2e tests build into a separate folder so they never clobber a dev build.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // CSV uploads go through server actions; the Sheet exports can be over the 1 MB default.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  transpilePackages: ["@jhc/core", "@jhc/shared"],
  turbopack: {
    root: path.resolve(__dirname, "../.."),
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
