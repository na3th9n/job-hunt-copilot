import type { AppComparison, LeadComparison, ShadowLead } from "./compare";

const MAX = 200;

function LeadList({ title, leads, testId }: { title: string; leads: ShadowLead[]; testId: string }) {
  return (
    <details className="rounded-md border border-border p-3" data-testid={testId} open={leads.length > 0 && leads.length <= 30}>
      <summary className="cursor-pointer text-sm font-medium">
        {title}: <span data-testid={`${testId}-count`}>{leads.length}</span>
      </summary>
      {leads.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-sm">
          {leads.slice(0, MAX).map((l, i) => (
            <li key={i}>
              {l.link ? (
                <a href={l.link} target="_blank" rel="noreferrer" className="hover:underline">
                  {l.company}: {l.role}
                </a>
              ) : (
                `${l.company}: ${l.role}`
              )}
              {l.location && <span className="text-muted-foreground"> · {l.location}</span>}
            </li>
          ))}
          {leads.length > MAX && <li className="text-muted-foreground">…and {leads.length - MAX} more.</li>}
        </ul>
      )}
    </details>
  );
}

export function LeadResults({ cmp, oldLabel }: { cmp: LeadComparison; oldLabel: string }) {
  return (
    <div className="space-y-2">
      <LeadList title="Found by both" leads={cmp.both} testId="shadow-both" />
      <LeadList title={`Only ${oldLabel}`} leads={cmp.onlyOld} testId="shadow-only-old" />
      <LeadList title="Only the app's prompts" leads={cmp.onlyNew} testId="shadow-only-new" />
    </div>
  );
}

export function AppResults({ cmp }: { cmp: AppComparison }) {
  return (
    <div className="space-y-2 text-sm" data-testid="shadow-apps">
      <p className="text-muted-foreground">
        {cmp.matched} applications in both · {cmp.onlySheet} only in the Sheet · {cmp.onlyApp} only in the app.
      </p>
      {cmp.differ.length === 0 ? (
        <p>No status differences.</p>
      ) : (
        <table className="w-full text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 font-normal">Company</th>
              <th className="py-1 font-normal">Position</th>
              <th className="py-1 font-normal">Sheet</th>
              <th className="py-1 font-normal">App</th>
            </tr>
          </thead>
          <tbody>
            {cmp.differ.slice(0, MAX).map((d, i) => (
              <tr key={i} className="border-t border-border" data-testid="shadow-status-diff">
                <td className="py-1">{d.company}</td>
                <td className="py-1">{d.position}</td>
                <td className="py-1">{d.sheetStatus}</td>
                <td className="py-1">{d.appStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
