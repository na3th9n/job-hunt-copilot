/** Ashby public job board API (no sign-in): api.ashbyhq.com/posting-api/job-board/{slug} */
import { getJson, nameFromSlug, toDate, type FetchFn, type SourcePosting } from "./types";

type AshbyJob = {
  id: string;
  title?: string;
  location?: string;
  secondaryLocations?: Array<{ location?: string }>;
  publishedAt?: string;
  isListed?: boolean;
  isRemote?: boolean;
  workplaceType?: string;
  employmentType?: string;
  department?: string;
  team?: string;
  jobUrl?: string;
  applyUrl?: string;
};

export const ashbyUrl = (slug: string) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`;

export function parseAshby(slug: string, data: unknown): SourcePosting[] {
  const jobs = (data as { jobs?: AshbyJob[] })?.jobs;
  if (!Array.isArray(jobs)) throw new Error(`ashby/${slug}: unexpected answer`);
  return jobs
    .filter((j) => j.id && j.title && (j.jobUrl || j.applyUrl) && j.isListed !== false)
    .map((j) => {
      const locations = [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter((s): s is string => !!s?.trim());
      return {
        source: "ashby",
        externalId: `${slug}:${j.id}`,
        company: nameFromSlug(slug),
        title: j.title!.trim(),
        location: locations.join("; ") || null,
        url: (j.jobUrl ?? j.applyUrl)!,
        postedAt: toDate(j.publishedAt),
        details: {
          board: `ashby/${slug}`,
          locations,
          remote: j.isRemote ?? null,
          workplaceType: j.workplaceType ?? null,
          employmentType: j.employmentType ?? null,
          team: j.team ?? j.department ?? null,
        },
      };
    });
}

export async function fetchAshby(fetchImpl: FetchFn, slug: string): Promise<SourcePosting[]> {
  return parseAshby(slug, await getJson(fetchImpl, ashbyUrl(slug)));
}
