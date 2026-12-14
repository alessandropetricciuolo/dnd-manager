import { notFound, redirect } from "next/navigation";

import { authorizationRequest, enabled } from "@/lib/mcp-api/eldaria/oauth";
import { getEldariaOAuthAccount } from "@/lib/mcp-api/eldaria/service";

export const dynamic = "force-dynamic";

export default async function EldariaAuthorizationPage({ searchParams }: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  if (!enabled()) notFound();
  const parsed = authorizationRequest.safeParse(searchParams);
  if (!parsed.success) return <Consent message="La richiesta di Muse è incompleta o scaduta." />;
  const params = parsed.data;
  const account = await getEldariaOAuthAccount();
  if (!account) {
    const query = new URLSearchParams(Object.entries(params));
    redirect(`/login?redirect=${encodeURIComponent(`/mcp/eldaria/authorize?${query}`)}`);
  }

  return (
    <Consent message={account.grantId
      ? "Muse potrà leggere la Wiki condivisa e i resoconti delle sessioni di Eldaria, salvare e aggiornare le sue sintesi riservate ai master e correggere la bozza autorizzata."
      : "Questo account B&D non ha un accesso individuale al connettore Eldaria."}>
      {account.email && <p className="text-sm">Account B&D <strong>{account.email}</strong></p>}
      <form className="flex flex-wrap gap-3" action="/mcp/eldaria/decision" method="post">
        {Object.entries(params).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
        <button className="rounded border border-barber-gold px-4 py-2" name="decision" value="deny">Rifiuta</button>
        {account.grantId && <button className="rounded bg-barber-red px-4 py-2" name="decision" value="approve">Autorizza Muse</button>}
      </form>
    </Consent>
  );
}

function Consent({ message, children }: { message: string; children?: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-barber-dark p-4 text-barber-paper">
      <section className="w-full max-w-md space-y-4 rounded-lg border border-barber-gold/40 p-6">
        <h1 className="text-2xl">Collega Muse a Eldaria</h1>
        <p>{message}</p>
        {children}
      </section>
    </main>
  );
}
