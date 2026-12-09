// URL + keys of the local Supabase in Docker. Refuses anything not on localhost.
// Run from apps/web (Playwright's working directory).
import { execSync } from "node:child_process";
import path from "node:path";

export function localSupabase() {
  const root = path.resolve(process.cwd(), "../..");
  const out = execSync("pnpm exec supabase status -o json", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const s = JSON.parse(out.slice(out.indexOf("{")));
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(s.API_URL)) throw new Error("Not a local Supabase");
  return { url: s.API_URL, publishableKey: s.PUBLISHABLE_KEY, secretKey: s.SECRET_KEY, dbUrl: s.DB_URL };
}
