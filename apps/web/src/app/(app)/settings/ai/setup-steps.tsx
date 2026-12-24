import Link from "next/link";
import { CodeBlock } from "./copy-button";
import { Section } from "../fields";

const KEY = "jhc_paste_your_key_here";

/** The claude_desktop_config.json entry. The key goes in env (no space in args: Windows quoting bug in mcp-remote). */
export function desktopConfig(appUrl: string) {
  return JSON.stringify(
    {
      mcpServers: {
        "job-hunt-copilot": {
          command: "npx",
          args: ["-y", "mcp-remote", `${appUrl}/api/mcp`, "--header", "Authorization:${AUTH_HEADER}"],
          env: { AUTH_HEADER: `Bearer ${KEY}` },
        },
      },
    },
    null,
    2,
  );
}

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <li className="flex gap-3">
    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-xs text-muted-foreground">{n}</span>
    <div className="min-w-0 flex-1 space-y-2">{children}</div>
  </li>
);

/** How to connect your own AI: Claude Desktop (connector), Claude Code, ChatGPT/Gemini (file), the import link and the file upload. */
export function SetupSteps({ appUrl, base = "" }: { appUrl: string; base?: string }) {
  const importExample = `curl -X POST ${appUrl}/api/import \\
  -H "Authorization: Bearer ${KEY}" \\
  -H "Content-Type: application/json" \\
  -d '{ "calls": [ { "tool": "get_search_settings", "input": {} } ] }'`;
  return (
    <div className="space-y-5" data-testid="setup-steps">
      <Section title="Set up Claude Desktop">
        <p className="text-sm text-muted-foreground">
          This adds Job Hunt Copilot as a connector (MCP) in Claude Desktop, so Claude can read your settings and save results here. You need{" "}
          <a href="https://nodejs.org" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
            Node.js
          </a>{" "}
          installed (it runs the small <code className="font-mono text-xs">mcp-remote</code> bridge).
        </p>
        <ol className="space-y-4 text-sm">
          <Step n={1}>
            <p>Create an import key above and copy it.</p>
          </Step>
          <Step n={2}>
            <p>
              In Claude Desktop, open <strong>Settings → Developer → Edit Config</strong>. That opens{" "}
              <code className="font-mono text-xs">claude_desktop_config.json</code> (on a Mac in{" "}
              <code className="font-mono text-xs">~/Library/Application Support/Claude/</code>, on Windows in{" "}
              <code className="font-mono text-xs">%APPDATA%\Claude\</code>).
            </p>
          </Step>
          <Step n={3}>
            <p>
              Add this, and replace <code className="font-mono text-xs">{KEY}</code> with your key. If the file already has{" "}
              <code className="font-mono text-xs">mcpServers</code>, add only the <code className="font-mono text-xs">job-hunt-copilot</code> entry
              inside it.
            </p>
            <CodeBlock code={desktopConfig(appUrl)} testId="desktop-config" />
          </Step>
          <Step n={4}>
            <p>
              Quit Claude Desktop completely and open it again. In a new chat, the tools menu should list <strong>job-hunt-copilot</strong>. Ask
              Claude “call get_profile from job-hunt-copilot” to check it works.
            </p>
          </Step>
          <Step n={5}>
            <p>Copy a prompt from the Prompts section below and paste it into a new chat.</p>
          </Step>
        </ol>
        <p className="text-xs text-muted-foreground">
          The “Add custom connector” button in Claude’s settings needs a sign-in flow (OAuth) this app doesn’t have yet, so use the config file
          above. Your key stays on your computer in that file. If you ever share or lose it, revoke it above.
        </p>
      </Section>

      <Section title="Run it every morning (scheduled task)">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          <li>
            In Claude Desktop, open <strong>Scheduled</strong> in the sidebar and create a new task.
          </li>
          <li>Paste the Daily run prompt (or the Job search prompt) from below as its instructions.</li>
          <li>Set it to run daily at the time you want your summary email (the app emails you right after the Daily run finishes, only when something changed), then press Run now once and watch it on the Runs page.</li>
          <li>When it asks to use the Job Hunt Copilot tools, allow them. Never allow anything that sends email or messages: the prompts don’t need it.</li>
        </ol>
        <p className="text-xs text-muted-foreground">
          A task can only use the connector on a computer where it’s set up as above, so keep that computer on at the scheduled time. If a day
          is missed, the app warns you on the Today page. When your profile or searches change, copy the prompt again into the task.
        </p>
      </Section>

      <Section title="Claude Code">
        <p className="text-sm text-muted-foreground">Add the connector once from a terminal (replace the key):</p>
        <CodeBlock code={`claude mcp add --transport http job-hunt-copilot ${appUrl}/api/mcp --header "Authorization: Bearer ${KEY}"`} testId="claude-code-cmd" />
      </Section>

      <Section title="ChatGPT, Gemini or another chat AI">
        <p className="text-sm text-muted-foreground">
          These can&apos;t use the connector with an import key yet, so they hand their results back as a file. No key needed. Turn on web search
          (ChatGPT: “Search”; Gemini has it on by default) so it can read job pages.
        </p>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm" data-testid="other-ai-steps">
          <li>Copy a prompt from the Prompts section below (start with the Job search prompt) and paste it into a new chat.</li>
          <li>
            When it finishes, ask: “Give me the results as the <code className="font-mono text-xs">{`{ "calls": [...] }`}</code> JSON file the prompt
            describes.” Download the file (or paste its text into a file ending in <code className="font-mono text-xs">.json</code>).
          </li>
          <li>
            Upload it on the{" "}
            <Link href={`${base}/import`} className="underline underline-offset-4">
              Import page
            </Link>{" "}
            under “Results file from your AI”. Your new leads show up on the Leads page.
          </li>
          <li>Never let it send an email, a message or an application for you: the prompts only ask it to draft.</li>
        </ol>
      </Section>

      <Section title="No connector? Use the import link or a file">
        <p className="text-sm text-muted-foreground">
          Every prompt also tells your AI what to do without the connector. Any AI or script can POST results to the import link with your key
          (open <code className="font-mono text-xs">{appUrl}/api/import</code> in a browser to see every tool and its input format):
        </p>
        <CodeBlock code={importExample} testId="import-link-example" />
        <p className="text-sm text-muted-foreground">
          Or ask your AI to write the same <code className="font-mono text-xs">{`{ "calls": [...] }`}</code> JSON to a file and upload it on the{" "}
          <Link href={`${base}/import`} className="underline underline-offset-4">
            Import page
          </Link>{" "}
          (“Results file from your AI”). No key needed for an upload: you’re already signed in.
        </p>
      </Section>
    </div>
  );
}
