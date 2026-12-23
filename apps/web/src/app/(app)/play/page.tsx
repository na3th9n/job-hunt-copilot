import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { loadGame } from "./load";
import { PlayView } from "./play-view";

export const metadata = { title: "Play · Job Hunt Copilot" };

export default function PlayPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PlayContent />
    </Suspense>
  );
}

async function PlayContent() {
  const initial = await loadGame();
  return <PlayView initial={initial} />;
}
