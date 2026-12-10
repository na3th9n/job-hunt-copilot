import { defineConfig } from "@trigger.dev/sdk";
import { syncEnvVars } from "@trigger.dev/build/extensions/core";
import { config as loadEnv } from "dotenv";

// Local: read the repo-root .env.local (git-ignored). CI/deploy: env vars are already set.
loadEnv({ path: "../../.env.local", quiet: true });

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? "",
  dirs: ["./src/trigger"],
  runtime: "node",
  maxDuration: 300,
  build: {
    extensions: [
      // On deploy, copy the server-side Supabase settings the jobs need into the
      // Trigger.dev environment, so they never have to be pasted into its dashboard.
      syncEnvVars(() => {
        const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
        if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) return [];
        return [
          { name: "SUPABASE_URL", value: SUPABASE_URL },
          { name: "SUPABASE_SECRET_KEY", value: SUPABASE_SECRET_KEY },
        ];
      }),
    ],
  },
});
