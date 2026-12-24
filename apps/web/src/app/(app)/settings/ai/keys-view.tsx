"use client";
import { useActions } from "@/components/app-env";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { Field, Section, inputCls } from "../fields";

export type ImportKey = { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

export function KeysView({ keys }: { keys: ImportKey[] }) {
  const { createImportKey, revokeImportKey } = useActions();
  const hydrated = useHydrated();
  const router = useRouter();
  const [name, setName] = useState("");
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function create() {
    setError(null);
    setCopied(false);
    start(async () => {
      const res = await createImportKey(name);
      if (!("key" in res)) return setError(res.error);
      setNewKey(res.key);
      setName("");
      router.refresh();
    });
  }

  function revoke(k: ImportKey) {
    if (!confirm(`Revoke "${k.name}"? Anything using it stops working.`)) return;
    setError(null);
    start(async () => {
      const res = await revokeImportKey(k.id);
      if (res.error) setError(res.error);
      router.refresh();
    });
  }

  return (
    <div className="space-y-5" data-testid="keys" data-hydrated={hydrated ? "" : undefined}>
      <p className="text-sm text-muted-foreground">
        Your own AI (for example Claude Desktop) does the job searching and drafting, and sends the results here. It signs in with an
        <strong className="font-medium text-foreground"> import key</strong>. A key can only read and write your own data, and the app never
        sends anything for you. Setup steps and the prompts are below.
      </p>

      <Section title="Create a key">
        <form
          className="flex items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <div className="flex-1">
            <Field label="Name" hint='Where you will use it, like "Claude Desktop on my laptop".'>
              <input data-testid="key-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            </Field>
          </div>
          <Button type="submit" disabled={pending || !name.trim()} className="mb-5">
            Create key
          </Button>
        </form>
        {newKey && (
          <div className="space-y-2 rounded-md border border-amber-400 bg-amber-50 p-3 text-sm dark:bg-amber-950/30" data-testid="new-key">
            <p className="font-medium">Copy this key now. It won&apos;t be shown again.</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded bg-background px-2 py-1.5 font-mono text-xs break-all" data-testid="new-key-value">
                {newKey}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(newKey);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setNewKey(null)}>
                Done
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" data-testid="form-error" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </Section>

      <Section title="Your keys">
        {keys.length === 0 ? (
          <p className="text-sm text-muted-foreground">No keys yet.</p>
        ) : (
          <table className="w-full text-sm" data-testid="key-list">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1.5 font-medium">Name</th>
                <th className="py-1.5 font-medium">Key</th>
                <th className="py-1.5 font-medium">Created</th>
                <th className="py-1.5 font-medium">Last used</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {keys.map((k) => (
                <tr key={k.id} data-testid="key-row" className={k.revoked_at ? "text-muted-foreground" : ""}>
                  <td className="py-2">{k.name}</td>
                  <td className="py-2 font-mono text-xs">{k.prefix}…</td>
                  <td className="py-2">
                    <LocalTime iso={k.created_at} />
                  </td>
                  <td className="py-2">{k.last_used_at ? <LocalTime iso={k.last_used_at} /> : "Never"}</td>
                  <td className="py-2 text-right">
                    {k.revoked_at ? (
                      <span data-testid="key-revoked">Revoked</span>
                    ) : (
                      <Button type="button" variant="outline" size="xs" disabled={pending} onClick={() => revoke(k)}>
                        Revoke
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}
