import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The demo (M11) reuses the app's views, so no view may import a server action
 * (or the browser Supabase client) as a value: it would run the real one.
 * Views take actions from useActions() instead.
 */
const src = path.resolve(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(p) && !p.includes(".test.") ? [p] : [];
  });

const resolve = (from: string, spec: string) => {
  const base = spec.startsWith("@/") ? path.join(src, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  return [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((f) => {
    try {
      return statSync(f).isFile();
    } catch {
      return false;
    }
  });
};

/** Everything the demo's pages load, following value imports (type imports are erased). */
function demoGraph() {
  const seen = new Set<string>();
  const external = new Set<string>();
  const todo = files(path.join(src, "app/demo"));
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(file, "utf8");
    for (const m of code.matchAll(/^(?:import|export)\s+(type\s+)?(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)) {
      if (m[1]) continue;
      const found = resolve(file, m[2]!);
      if (found) todo.push(found);
      else external.add(m[2]!);
    }
    for (const m of code.matchAll(/\bimport\(\s*["']([^"']+)["']/g)) {
      const found = resolve(file, m[1]!);
      if (found) todo.push(found);
    }
  }
  return { files: [...seen], external };
}

describe("the public demo's code", () => {
  const graph = demoGraph();

  it("reaches the shared views", () => {
    expect(graph.files.some((f) => f.endsWith("leads-view.tsx"))).toBe(true);
    expect(graph.files.some((f) => f.endsWith("outreach-view.tsx"))).toBe(true);
  });

  it("imports no server action, server helper, database or Supabase client", () => {
    const server = graph.files.filter((f) => /^\s*["']use server["']|import ["']server-only["']/m.test(readFileSync(f, "utf8")) || /\/lib\/(supabase\/|db\.|auth\.)/.test(f));
    expect(server.map((f) => path.relative(src, f))).toEqual([]);
    expect([...graph.external].filter((s) => /supabase|postgres|@jhc\/db|maintenance|connector|next\/headers/.test(s))).toEqual([]);
  });
});
