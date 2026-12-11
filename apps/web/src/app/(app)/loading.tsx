import { PageSkeleton } from "@/components/page-skeleton";

/** Shown the instant a nav link is clicked, while the server builds the page (M2 click-lag fix). */
export default function Loading() {
  return <PageSkeleton />;
}
