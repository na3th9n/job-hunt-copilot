/**
 * The connector (D16): tools the user's own AI calls to read their profile and
 * settings and to send results back. The same tools back the MCP endpoint,
 * the import link (HTTP) and the file upload.
 *
 * Hard rule: there is no tool that sends, applies or posts anything. A test
 * fails if a tool name or description suggests otherwise.
 */
import type postgres from "postgres";
import type { z } from "zod";

export type Channel = "connector" | "link" | "upload";

export type ToolContext = {
  /** A transaction running as the key's owner (role authenticated + their id), so RLS applies. */
  tx: postgres.TransactionSql;
  userId: string;
  channel: Channel;
  now: Date;
};

export type ToolDef<I = unknown, O = unknown> = {
  name: string;
  title: string;
  description: string;
  /** Must be a z.object(...). Everything the AI sends is checked against it. */
  input: z.ZodType<I>;
  /** True for tools that only read. */
  readOnly?: boolean;
  handler: (ctx: ToolContext, input: I) => Promise<O>;
};

/** Keeps the input type of each tool while storing them in one list. */
export function defineTool<S extends z.ZodType, O>(t: {
  name: string;
  title: string;
  description: string;
  input: S;
  readOnly?: boolean;
  handler: (ctx: ToolContext, input: z.output<S>) => Promise<O>;
}): ToolDef {
  return t as unknown as ToolDef;
}

/** An error whose message is safe to show to the user's AI (bad input, not found...). */
export class ToolError extends Error {}
