"use client";

import { useRef, useState } from "react";
import Link from "next/link";

const focusRingClass =
  "rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-light";

export type SupportFaqItem = {
  id: string;
  question: string;
  answer: React.ReactNode;
};

const FAQ_ITEMS: SupportFaqItem[] = [
  {
    id: "faq-social-login",
    question: "Perché l'accesso con Google o Apple mi chiede un account già registrato?",
    answer: (
      <p>
        La registrazione di un nuovo profilo avviene dal flusso email sul sito web perché richiede la
        verifica obbligatoria della maggiore età (<strong className="font-semibold text-parchment-100">18+</strong>).
        Una volta creato il profilo, puoi accedere con <strong className="font-semibold text-parchment-100">Google</strong>{" "}
        usando la stessa email verificata, oppure collegare <strong className="font-semibold text-parchment-100">Sign in with Apple</strong>{" "}
        (anche con <em>«Nascondi la mia email»</em>) dall&apos;app iOS in{" "}
        <em>Profilo → Account → Collega account Apple</em>.
      </p>
    ),
  },
  {
    id: "faq-password-recovery",
    question: "Ho dimenticato la password o non ricevo l'email di ripristino: cosa faccio?",
    answer: (
      <p>
        Avvia la procedura da{" "}
        <Link href="/forgot-password" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
          Recupero password
        </Link>{" "}
        inserendo l&apos;email esatta del tuo account e controlla anche le cartelle Spam o Promozioni.
        Il link inviato apre la schermata protetta per impostare la nuova password. Se non ricevi
        nulla entro 10 minuti, scrivici dal modulo qui sotto indicando il tuo nickname.
      </p>
    ),
  },
  {
    id: "faq-push-notifications",
    question: "Non ricevo le notifiche push su iPhone o Android: quali impostazioni devo controllare?",
    answer: (
      <p>
        Verifica tre punti: (1) di aver concesso il permesso notifiche a{" "}
        <strong className="font-semibold text-parchment-100">Barber &amp; Dragons Mobile</strong> nelle
        impostazioni di iOS o Android; (2) che gli interruttori{" "}
        <em>Sussurri</em> e <em>Sessioni</em> siano attivi nell&apos;app in <em>Profilo → Account</em>;
        (3) che sul sito web in{" "}
        <Link href="/profile" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
          Impostazioni profilo
        </Link>{" "}
        non sia attivo il blocco generale degli avvisi dell&apos;account. Ricorda inoltre che l&apos;app
        mobile attuale supporta smartphone iPhone e Android (iPad non è supportato nell&apos;MVP).
      </p>
    ),
  },
  {
    id: "faq-gm-remote-qr",
    question: "La fotocamera non legge il codice QR del telecomando GM Screen: come lo collego?",
    answer: (
      <p>
        Controlla di aver autorizzato il permesso Fotocamera nelle impostazioni del telefono (la
        scansione avviene interamente in locale sul dispositivo, senza inviare immagini o video al
        server) e inquadra il QR generato dal GM Screen attivo su{" "}
        <span className="font-mono text-parchment-100">barberanddragons.com</span>. In alternativa puoi
        incollare manualmente l&apos;URL o il codice di sessione nella schermata di abbinamento.
      </p>
    ),
  },
  {
    id: "faq-campaigns-wiki",
    question: "Perché in alcune giocate vedo solo Sessioni e Scheda PG e non Wiki, Mappe o Taverna?",
    answer: (
      <p>
        È il comportamento previsto per formato: nelle giocate <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">oneshot</code>,{" "}
        <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">quest</code> e{" "}
        <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">torneo</code>{" "}
        i giocatori accedono a Sessioni, Scheda PG generata e Sussurri su mobile. Nelle campagne{" "}
        <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">long</code>{" "}
        (come Eldaria, previa ammissione del GM dopo il colloquio conoscitivo) si sbloccano anche
        Diario &amp; Lore (Wiki, Mappe, Bacheca Missioni, Compagni Party) e la Taverna mobile.
      </p>
    ),
  },
  {
    id: "faq-whisper-safety",
    question: "Come segnalo un messaggio inappropriato o sblocco un utente nei Sussurri (Whisper)?",
    answer: (
      <p>
        In qualsiasi conversazione Whisper dell&apos;app mobile tocca{" "}
        <strong className="font-semibold text-parchment-100">«Segnala o blocca»</strong>: scegliendo{" "}
        <em>Segnala</em> invii il messaggio alla coda di moderazione dell&apos;Admin; scegliendo{" "}
        <em>Blocca → Blocca account</em> interrompi subito i sussurri in entrambe le direzioni. Puoi
        rimuovere un blocco in ogni momento da{" "}
        <em>Profilo → Account → Account bloccati nei sussurri</em>.
      </p>
    ),
  },
  {
    id: "faq-account-deletion",
    question: "Come richiedo la cancellazione definitiva dell'account e cosa succede ai miei dati?",
    answer: (
      <p>
        Puoi inviare la richiesta autenticata dalla pagina{" "}
        <Link href="/delete-account" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
          Eliminazione account
        </Link>{" "}
        sul sito oppure dall&apos;app mobile in <em>Profilo → Account → Richiedi eliminazione account</em>.
        L&apos;Admin completa la cancellazione transazionale entro{" "}
        <strong className="font-semibold text-parchment-100">30 giorni</strong>, revoca eventuali token
        Apple e ti invia un&apos;email di conferma finale. Tutti i dettagli sono documentati nell&apos;
        <Link href="/privacy" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
          Informativa Privacy
        </Link>
        .
      </p>
    ),
  },
];

export function SupportFaqAccordion() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [allExpanded, setAllExpanded] = useState(false);

  function syncExpandedState() {
    const root = containerRef.current;
    if (!root) return;
    const items = root.querySelectorAll<HTMLDetailsElement>(":scope > details");
    const everyOpen = items.length > 0 && Array.prototype.every.call(items, (d: HTMLDetailsElement) => d.open);
    setAllExpanded(everyOpen);
  }

  function handleToggleAll() {
    const root = containerRef.current;
    if (!root) return;
    const nextOpen = !allExpanded;
    const items = root.querySelectorAll<HTMLDetailsElement>(":scope > details");
    items.forEach((details) => {
      details.open = nextOpen;
    });
    setAllExpanded(nextOpen);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-parchment-300">
          Puoi aprire più risposte contemporaneamente per confrontare i passaggi.
        </p>
        <button
          type="button"
          aria-expanded={allExpanded}
          onClick={handleToggleAll}
          className={`support-touch-control inline-flex min-h-[44px] items-center rounded-lg border border-brass-base/40 bg-guild-oak px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-brass-light transition hover:border-brass-base hover:bg-brass-base/15 ${focusRingClass}`}
        >
          {allExpanded ? "Comprimi tutte" : "Espandi tutte"}
        </button>
      </div>

      <div ref={containerRef} className="support-accordion space-y-3">
        {FAQ_ITEMS.map((item) => (
          <details
            key={item.id}
            id={item.id}
            onToggle={syncExpandedState}
            className="rounded-xl border border-guild-border bg-guild-stone/80 transition open:border-brass-base/50"
          >
            <summary
              className={`support-touch-control flex min-h-[52px] cursor-pointer select-none items-center gap-3 px-4 py-3.5 text-left text-sm font-semibold text-parchment-100 transition hover:text-brass-light sm:px-5 sm:text-base ${focusRingClass}`}
            >
              <span>{item.question}</span>
            </summary>
            <div className="border-t border-guild-border/70 px-4 py-4 text-sm leading-7 text-parchment-200 sm:px-5 sm:text-base">
              {item.answer}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
