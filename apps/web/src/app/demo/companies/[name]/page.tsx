import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { CompanyScreen } from "../../_lib/screens";

// The demo is all browser data; skip Next's instant-navigation check (dev only).
export const instant = false;

export const metadata = { title: "Company (demo) · Job Hunt Copilot" };
// The demo draws its pages in the browser only, so skip Next.js\'s dev-only instant-navigation check.
export const instant = false;

/** One sample value so the build can pre-draw the shell, as on the real company page. */
export function generateStaticParams() {
  return [{ name: "example" }];
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CompanyScreen />
    </Suspense>
  );
}
