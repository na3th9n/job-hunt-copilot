/** A new server value arrived: take it, except where the draft was edited. */
export function followServer<T>(draft: T, clean: T, server: T): T {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (isPlainObject(draft) && isPlainObject(clean) && isPlainObject(server)) {
    return Object.fromEntries(Object.entries(server).map(([k, v]) => [k, same(draft[k], clean[k]) ? v : draft[k]])) as T;
  }
  return same(draft, clean) ? server : draft;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
