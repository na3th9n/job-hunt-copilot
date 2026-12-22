/** Greenhouse public job board API (no sign-in): boards-api.greenhouse.io/v1/boards/{slug}/jobs */
import { getJson, nameFromSlug, toDate, type FetchFn, type SourcePosting } from "./types";

type GhJob = {
  id: number | string;
  title?: string;
  absolute_url?: string;
  location?: { name?: string } | null;
  company_name?: string;
  first_published?: string | null;
  updated_at?: string | null;
  requisition_id?: string | null;
};

export const greenhouseUrl = (slug: string) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=false`;

export function parseGreenhouse(slug: string, data: unknown): SourcePosting[] {
  const jobs = (data as { jobs?: GhJob[] })?.jobs;
  if (!Array.isArray(jobs)) throw new Error(`greenhouse/${slug}: unexpected answer`);
  return jobs
    .filter((j) => j.id !== undefined && j.title && j.absolute_url)
    .map((j) => ({
      source: "greenhouse",
      externalId: `${slug}:${j.id}`,
      company: j.company_name?.trim() || nameFromSlug(slug),
      title: j.title!.trim(),
      location: j.location?.name?.trim() || null,
      url: j.absolute_url!,
      postedAt: toDate(j.first_published) ?? toDate(j.updated_at),
      details: { board: `greenhouse/${slug}`, updatedAt: j.updated_at ?? null },
    }));
}

export async function fetchGreenhouse(fetchImpl: FetchFn, slug: string): Promise<SourcePosting[]> {
  return parseGreenhouse(slug, await getJson(fetchImpl, greenhouseUrl(slug)));
}
