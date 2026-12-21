// Builds and starts the app against the local Supabase. Env vars set here
// override anything in .env.local, so the hosted project is never touched.
import { execSync, spawn } from "node:child_process";
import { localSupabase } from "./local-env.mjs";

const port = process.argv[2] ?? "3100";
const local = localSupabase();
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: local.url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
  SUPABASE_URL: local.url,
  SUPABASE_SECRET_KEY: local.secretKey,
  DATABASE_URL: local.dbUrl,
  NEXT_DIST_DIR: ".next-e2e",
};
execSync("pnpm exec next build", { stdio: "inherit", env });
spawn("pnpm", ["exec", "next", "start", "-p", port], { stdio: "inherit", env });
