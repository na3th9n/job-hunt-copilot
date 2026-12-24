import { useState } from "react";
import { followServer } from "./follow-server";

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

/**
 * The same for a text box or a form: what you've typed and not saved is never
 * overwritten, everything else follows the server. For a plain object this
 * works field by field, so saving an old form can't undo newer values.
 *
 * Call `markSaved(sent)` after a successful save: what was sent no longer counts
 * as typed, even if the server tidied it (trimmed spaces, say).
 */
export function useServerDraft<T>(server: T) {
  const [draft, setDraft] = useState(server);
  // `last`: the latest server value. `clean`: what an untouched draft equals.
  const [{ last, clean }, setBase] = useState({ last: server, clean: server });
  const serverChanged = JSON.stringify(last) !== JSON.stringify(server);
  if (serverChanged) {
    setBase({ last: server, clean: server });
    setDraft(followServer(draft, clean, server));
  }
  const markSaved = (sent: T) => setBase((b) => ({ ...b, clean: sent }));
  return [draft, setDraft, markSaved] as const;
}
