import { defineConfig } from "@trigger.dev/sdk";
import { config as loadEnv } from "dotenv";

// Local: read the repo-root .env.local (git-ignored). CI/deploy: env vars are already set.
loadEnv({ path: "../../.env.local", quiet: true });

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? "",
  dirs: ["./src/trigger"],
  runtime: "node",
  maxDuration: 300,
});
