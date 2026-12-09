export function Placeholder({ title, comingIn }: { title: string; comingIn: string }) {
  return (
    <div>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-neutral-500">Nothing here yet. This page arrives in {comingIn}.</p>
    </div>
  );
}
