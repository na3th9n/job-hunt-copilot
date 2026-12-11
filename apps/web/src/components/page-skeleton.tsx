import { Skeleton } from "@/components/ui/skeleton";

/** Grey outline of a page, shown while its data loads (M2 click-lag fix). */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mb-6 border-b border-border pb-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="mt-3 h-3 w-40" />
      </div>
      <div className="space-y-px border border-border">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full rounded-none" />
        ))}
      </div>
    </div>
  );
}
