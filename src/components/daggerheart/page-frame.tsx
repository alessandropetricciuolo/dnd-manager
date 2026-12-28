import Link from "next/link";

/** Cornice comune delle pagine Daggerheart della campagna. */
export function DaggerheartPageFrame({
  campaignId,
  title,
  error,
  children,
}: {
  campaignId: string;
  title?: string;
  error?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-3 py-5 text-barber-paper sm:px-6">
      <Link href={`/campaigns/${campaignId}?tab=pg`} className="inline-block text-sm underline">
        Torna ai personaggi
      </Link>
      {title ? <h1 className="font-serif text-2xl font-bold text-barber-gold">{title}</h1> : null}
      {error ? (
        <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">{error}</p>
      ) : null}
      {children}
    </div>
  );
}
