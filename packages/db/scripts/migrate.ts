// Applies Drizzle migrations to DATABASE_URL. Safe to re-run: already-applied ones are skipped.
import "./env";
import { runMigrations } from "../src/migrate";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
await runMigrations(url);
console.log(`Migrations applied to ${new URL(url).host}`);
