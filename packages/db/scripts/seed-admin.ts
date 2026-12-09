// Adds ADMIN_EMAIL (from .env.local, never committed) to the allow-list as admin.
// Usage: pnpm db:seed-admin            -> seeds ADMIN_EMAIL
//        pnpm db:seed-admin a@b.com    -> adds a@b.com as a normal user
import "./env";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const arg = process.argv[2];
const email = (arg ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
if (!email.includes("@")) throw new Error("Pass an email or set ADMIN_EMAIL in .env.local");
const isAdmin = !arg;

const sql = postgres(url, { max: 1, prepare: false });
await sql`
  insert into public.allow_list (email, is_admin) values (${email}, ${isAdmin})
  on conflict (email) do update set is_admin = excluded.is_admin or allow_list.is_admin`;
await sql.end();
console.log(`Allow-listed ${email.replace(/^(.).*@/, "$1***@")}${isAdmin ? " (admin)" : ""}`);
