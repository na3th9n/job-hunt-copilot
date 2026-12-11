import { Skeleton } from "@/components/ui/skeleton";

/** Grey outline of a page, shown while its data loads (M2 click-lag fix). */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mb-5">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="mt-2 h-4 w-56" />
      </div>
      <div className="space-y-px overflow-hidden rounded-md border border-border">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full rounded-none" />
        ))}
      </div>
    </div>
  );
}
