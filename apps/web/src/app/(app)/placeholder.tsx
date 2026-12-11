import { PageHeader } from "@/components/page-header";

export function Placeholder({ title, comingIn }: { title: string; comingIn: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <p className="text-muted-foreground">Nothing here yet. This page arrives in {comingIn}.</p>
    </div>
  );
}
