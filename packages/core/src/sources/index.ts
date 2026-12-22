export * from "./types";
export * from "./simplify";
export * from "./greenhouse";
export * from "./ashby";
export * from "./lever";
export * from "./prefilter";

import { fetchAshby } from "./ashby";
import { fetchGreenhouse } from "./greenhouse";
import { fetchLever } from "./lever";
import type { FetchFn, SourcePosting } from "./types";

/** Fetches one ATS board, written "greenhouse/stripe", "ashby/linear" or "lever/plaid". */
export function fetchAtsBoard(fetchImpl: FetchFn, board: string): Promise<SourcePosting[]> {
  const [kind, slug] = board.split("/") as [string, string];
  if (kind === "greenhouse") return fetchGreenhouse(fetchImpl, slug);
  if (kind === "ashby") return fetchAshby(fetchImpl, slug);
  if (kind === "lever") return fetchLever(fetchImpl, slug);
  return Promise.reject(new Error(`Unknown board "${board}"`));
}
