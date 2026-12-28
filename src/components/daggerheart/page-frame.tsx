import Link from "next/link";
import { Avviso } from "@/components/daggerheart/kit";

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
    <div className="mx-auto w-full max-w-6xl space-y-4 px-3 py-5 text-barber-paper sm:px-6">
      <Link href={`/campaigns/${campaignId}?tab=pg`} className="dh-btn-quieto inline-flex items-center text-sm">
        Torna ai personaggi
      </Link>
      {title ? <h1 className="font-serif text-2xl font-bold text-barber-gold">{title}</h1> : null}
      {error ? <Avviso role="alert">{error}</Avviso> : null}
      {children}
    </div>
  );
}
