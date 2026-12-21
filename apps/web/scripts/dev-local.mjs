// Dev server pointed at the LOCAL Supabase in Docker (never the hosted one).
// Usage: node scripts/dev-local.mjs [port]   (from apps/web; run `pnpm db:start` first)
import { spawn } from "node:child_process";
import { localSupabase } from "../e2e/local-env.mjs";

const port = process.argv[2] ?? "3001";
const local = localSupabase();
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: local.url,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
  SUPABASE_URL: local.url,
  SUPABASE_SECRET_KEY: local.secretKey,
  DATABASE_URL: local.dbUrl,
  NEXT_DIST_DIR: ".next-local",
};
spawn("pnpm", ["exec", "next", "dev", "-p", port], { stdio: "inherit", env });
