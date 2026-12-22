/** Lever public postings API (no sign-in): api.lever.co/v0/postings/{slug}?mode=json */
import { getJson, nameFromSlug, toDate, type FetchFn, type SourcePosting } from "./types";

type LeverJob = {
  id: string;
  text?: string;
  hostedUrl?: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  country?: string;
  categories?: { commitment?: string; location?: string; team?: string; allLocations?: string[] };
};

export const leverUrl = (slug: string) => `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`;

export function parseLever(slug: string, data: unknown): SourcePosting[] {
  if (!Array.isArray(data)) {
    const err = (data as { error?: string })?.error;
    throw new Error(`lever/${slug}: ${err ?? "unexpected answer"}`);
  }
  return (data as LeverJob[])
    .filter((j) => j.id && j.text && (j.hostedUrl || j.applyUrl))
    .map((j) => {
      const c = j.categories ?? {};
      const locations = c.allLocations?.length ? c.allLocations : c.location ? [c.location] : [];
      return {
        source: "lever",
        externalId: `${slug}:${j.id}`,
        company: nameFromSlug(slug),
        title: j.text!.trim(),
        location: locations.join("; ") || null,
        url: (j.hostedUrl ?? j.applyUrl)!,
        postedAt: toDate(j.createdAt),
        details: {
          board: `lever/${slug}`,
          locations,
          commitment: c.commitment ?? null,
          team: c.team ?? null,
          workplaceType: j.workplaceType ?? null,
          country: j.country ?? null,
        },
      };
    });
}

export async function fetchLever(fetchImpl: FetchFn, slug: string): Promise<SourcePosting[]> {
  return parseLever(slug, await getJson(fetchImpl, leverUrl(slug)));
}
