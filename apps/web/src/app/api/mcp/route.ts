/**
 * The connector (MCP, D16) for the user's own AI, e.g. Claude Desktop.
 * Signed in with an import key: "Authorization: Bearer jhc_...".
 * Stateless Streamable HTTP: each request builds a fresh server.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { TOOLS, callTool, keyFromHeaders, verifyImportKey } from "@jhc/core/connector";
import { db } from "@/lib/db";

export const maxDuration = 60;

function unauthorized() {
  return new Response(JSON.stringify({ error: "Missing, wrong or revoked import key. Create one in Settings → Connect your AI." }), {
    status: 401,
    headers: { "content-type": "application/json", "www-authenticate": 'Bearer realm="job-hunt-copilot"' },
  });
}

async function handle(req: Request) {
  const sql = db();
  const userId = await verifyImportKey(sql, keyFromHeaders(req.headers));
  if (!userId) return unauthorized();

  const server = new McpServer(
    { name: "job-hunt-copilot", version: "1.0.0" },
    { instructions: "Job Hunt Copilot stores your job search. It has no tool that sends or applies to anything: draft only." },
  );
  for (const t of TOOLS) {
    server.registerTool(
      t.name,
      { title: t.title, description: t.description, inputSchema: t.input as never, annotations: { readOnlyHint: !!t.readOnly, destructiveHint: false, openWorldHint: false } },
      (async (args: unknown) => {
        const r = await callTool(sql, userId, "connector", t.name, args);
        const text = JSON.stringify(r.ok ? r.result : { error: r.error });
        return { content: [{ type: "text" as const, text }], isError: !r.ok };
      }) as never,
    );
  }
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(req);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
