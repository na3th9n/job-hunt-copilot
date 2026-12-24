import { useState } from "react";

/**
 * Local state that starts from a server prop and takes the new value whenever
 * the server sends one. Next keeps recently left pages mounted (Cache
 * Components), so a plain useState(prop) would keep showing the old data when
 * you come back. Optimistic edits stay until the next server value.
 */
export function useServerState<T>(server: T) {
  const [state, setState] = useState(server);
  const [seen, setSeen] = useState(server);
  if (seen !== server) {
    setSeen(server);
    setState(server);
  }
  return [state, setState] as const;
}

/** The same for a text box: an edit that hasn't been saved is never overwritten. */
export function useServerDraft(server: string) {
  const [draft, setDraft] = useState(server);
  const [seen, setSeen] = useState(server);
  if (seen !== server) {
    setSeen(server);
    if (draft === seen) setDraft(server);
  }
  return [draft, setDraft] as const;
}
