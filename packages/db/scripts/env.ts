// Loads the repo-root .env.local (git-ignored). Variables already set in the
// environment win, so `DATABASE_URL=... pnpm db:migrate` targets another database.
import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
config({ path: path.join(root, ".env.local"), quiet: true });
