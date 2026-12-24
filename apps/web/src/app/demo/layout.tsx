import { DemoShell } from "./_lib/shell";

export const metadata = { title: "Demo · Job Hunt Copilot" };

/** The public demo (M11): no sign-in, no database. Data lives in the visitor's browser. */
export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return <DemoShell>{children}</DemoShell>;
}
