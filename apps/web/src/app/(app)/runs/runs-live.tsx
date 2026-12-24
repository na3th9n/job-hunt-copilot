"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { RunsView, type RunRow } from "./runs-view";
import { useServerState } from "@/lib/use-server-state";

export type { RunRow };

/** Runs list that updates live: Supabase Realtime pushes every change to this user's runs rows. */
export function RunsLive({ userId, initialRuns }: { userId: string; initialRuns: RunRow[] }) {
  const [runs, setRuns] = useServerState(initialRuns);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;

    (async () => {
      // Hand the signed-in user's token to Realtime *before* joining, so the
      // database checks RLS as this user (otherwise it may join as anonymous
      // and silently receive nothing).
      const { data } = await supabase.auth.getSession();
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      if (cancelled) return;

      // A unique channel name per mount: the browser client is shared, and reusing a
      // name after React re-mounts this component would attach to a removed channel.
      channel = supabase
        .channel(`runs:${userId}:${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "runs", filter: `user_id=eq.${userId}` },
          (payload) => {
            if (payload.eventType === "DELETE") {
              const goneId = (payload.old as { id?: string }).id;
              setRuns((prev) => prev.filter((r) => r.id !== goneId));
              return;
            }
            const row = payload.new as RunRow;
            if (!row?.id) return;
            setRuns((prev) => {
              const rest = prev.filter((r) => r.id !== row.id);
              const existing = prev.find((r) => r.id === row.id);
              const merged = { ...existing, ...row } as RunRow;
              return [merged, ...rest].sort((a, b) => b.created_at.localeCompare(a.created_at));
            });
          },
        )
        .subscribe((status) => {
          setLive(status === "SUBSCRIBED");
        });
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [userId, setRuns]);

  return <RunsView runs={runs} live={live} />;
}
