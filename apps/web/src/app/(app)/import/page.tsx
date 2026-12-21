import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { ImportView } from "./import-view";
import { ResultsUpload } from "./results-upload";

export const metadata = { title: "Import · Job Hunt Copilot" };

export default function ImportPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ImportPageContent />
    </Suspense>
  );
}

async function ImportPageContent() {
  await getCurrentUser();
  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Import"
        subtitle="Bring in your Google Sheet. In Sheets: File → Download → Comma-separated values (.csv), once per tab (Jobs, Job leads, Outreach)."
      />
      <ImportView />
      <ResultsUpload />
    </div>
  );
}
