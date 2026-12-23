"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { addToAllowList, removeFromAllowList, setAdmin } from "./actions";

export type AllowRow = { email: string; is_admin: boolean; note: string | null; created_at: string };
export type UserRow = {
  email: string;
  joinedAt: string;
  lastSignInAt: string | null;
  lastRunAt: string | null;
  leads: number;
  applications: number;
  allowed: boolean;
};

const inputCls = "h-8 rounded-md border border-border bg-background px-2 text-sm outline-none focus:border-ring";
const th = "px-3 py-2 font-medium";
const td = "px-3 py-1.5";

export function AdminView({ me, allowList, users }: { me: string; allowList: AllowRow[]; users: UserRow[] }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [asAdmin, setAsAdmin] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const signedUp = new Set(users.map((u) => u.email));

  const run = (fn: () => Promise<{ error?: string }>, ok: string) => {
    setMsg(null);
    start(async () => {
      const res = await fn();
      if (res.error) setMsg({ ok: false, text: res.error });
      else {
        setMsg({ ok: true, text: ok });
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-8" data-testid="admin" data-hydrated={hydrated ? "" : undefined}>
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Allow-list ({allowList.length})</h2>
        <p className="text-sm text-muted-foreground">Only these emails can use the app. Removing someone stops their sign-in and their AI&apos;s import keys straight away; their data stays until they delete it.</p>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const res = await addToAllowList(email, asAdmin, note);
              if (!res.error) {
                setEmail("");
                setNote("");
                setAsAdmin(false);
              }
              return res;
            }, "Added.");
          }}
        >
          <input aria-label="Email to allow" type="email" placeholder="friend@example.com" className={`${inputCls} w-64`} value={email} onChange={(e) => setEmail(e.target.value)} />
          <input aria-label="Note" placeholder="Note (optional)" className={`${inputCls} w-48`} value={note} onChange={(e) => setNote(e.target.value)} />
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={asAdmin} onChange={(e) => setAsAdmin(e.target.checked)} />
            Admin
          </label>
          <Button type="submit" size="sm" disabled={pending || !email.trim()}>
            Add to allow-list
          </Button>
        </form>
        {msg && (
          <p role="status" data-testid="admin-status" className={`text-sm ${msg.ok ? "text-muted-foreground" : "text-destructive"}`}>
            {msg.text}
          </p>
        )}
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm" data-testid="allow-list">
            <thead className="bg-accent/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className={th}>Email</th>
                <th className={th}>Note</th>
                <th className={th}>Added</th>
                <th className={th}>Signed up</th>
                <th className={th}>Admin</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {allowList.map((a) => {
                const self = a.email === me;
                return (
                  <tr key={a.email} className="border-t border-border" data-testid="allow-row">
                    <td className={`${td} font-medium`}>
                      {a.email}
                      {self && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                    </td>
                    <td className={`${td} text-muted-foreground`}>{a.note ?? ""}</td>
                    <td className={`${td} text-muted-foreground`}>
                      <LocalTime iso={a.created_at} />
                    </td>
                    <td className={`${td} text-muted-foreground`}>{signedUp.has(a.email) ? "Yes" : "Not yet"}</td>
                    <td className={td}>
                      <input
                        type="checkbox"
                        aria-label={`Admin: ${a.email}`}
                        checked={a.is_admin}
                        disabled={pending || (self && a.is_admin)}
                        onChange={(e) => run(() => setAdmin(a.email, e.target.checked), "Saved.")}
                      />
                    </td>
                    <td className={`${td} text-right`}>
                      {!self && (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={pending}
                          onClick={() => {
                            if (confirm(`Remove ${a.email} from the allow-list? They won't be able to sign in or use their import keys.`)) run(() => removeFromAllowList(a.email), "Removed.");
                          }}
                        >
                          Remove
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Users ({users.length})</h2>
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm" data-testid="users">
            <thead className="bg-accent/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className={th}>Email</th>
                <th className={th}>Joined</th>
                <th className={th}>Last sign-in</th>
                <th className={th}>Last run</th>
                <th className={`${th} text-right`}>Leads</th>
                <th className={`${th} text-right`}>Applications</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.email} className="border-t border-border" data-testid="user-row">
                  <td className={`${td} font-medium`}>
                    {u.email}
                    {!u.allowed && <span className="ml-2 text-xs text-destructive">not on allow-list</span>}
                  </td>
                  <td className={`${td} text-muted-foreground`}>
                    <LocalTime iso={u.joinedAt} />
                  </td>
                  <td className={`${td} text-muted-foreground`}>{u.lastSignInAt ? <LocalTime iso={u.lastSignInAt} /> : "Never"}</td>
                  <td className={`${td} text-muted-foreground`}>{u.lastRunAt ? <LocalTime iso={u.lastRunAt} /> : "None yet"}</td>
                  <td className={`${td} text-right`}>{u.leads}</td>
                  <td className={`${td} text-right`}>{u.applications}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
