import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Reads the URL and keys of the local Supabase in Docker (never the hosted project). */
export function localSupabase() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
  const out = execSync("pnpm exec supabase status -o json", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const s = JSON.parse(out.slice(out.indexOf("{"))) as Record<string, string>;
  const url = s.API_URL!;
  if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error("Not a local Supabase");
  return { url, publishableKey: s.PUBLISHABLE_KEY!, secretKey: s.SECRET_KEY!, dbUrl: s.DB_URL! };
}
