/** A job posting from a source the app fetches itself (D19), in one shape for every source. */
export type SourcePosting = {
  /** "simplify", "greenhouse", "ashby" or "lever". */
  source: string;
  /** Stable id within the source (ATS ids are prefixed with the board slug). */
  externalId: string;
  company: string;
  title: string;
  location: string | null;
  url: string;
  postedAt: Date | null;
  details: Record<string, unknown>;
};

export type FetchFn = typeof fetch;

/** Per-request time limit for every source. */
export const SOURCE_TIMEOUT_MS = 20_000;

const HEADERS = { "user-agent": "JobHuntCopilot/1.0 (open-source job tracker)", accept: "application/json, text/plain, */*" };

async function get(fetchImpl: FetchFn, url: string): Promise<Response> {
  const res = await fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res;
}

export async function getText(fetchImpl: FetchFn, url: string): Promise<string> {
  return (await get(fetchImpl, url)).text();
}

export async function getJson(fetchImpl: FetchFn, url: string): Promise<unknown> {
  return (await get(fetchImpl, url)).json();
}

export function toDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(v as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Drops tracking parameters (utm_*, ref) so the same job always has the same URL. */
export function cleanUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k) || k === "ref") u.searchParams.delete(k);
    u.hash = "";
    return u.toString();
  } catch {
    return raw;
  }
}

/** "stripe" → "Stripe", "open-ai" → "Open Ai" (only used when a board doesn't give its company name). */
export function nameFromSlug(slug: string): string {
  return slug
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}
