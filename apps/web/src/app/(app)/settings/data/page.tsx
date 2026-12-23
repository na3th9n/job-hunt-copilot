import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { DataView } from "./data-view";

export const metadata = { title: "Your data · Job Hunt Copilot" };

export default function YourDataPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DataContent />
    </Suspense>
  );
}

async function DataContent() {
  const user = await getCurrentUser();
  return <DataView email={user.email} />;
}
