import type { Metadata } from "next";
import Link from "next/link";
import {
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  HelpCircle,
  KeyRound,
  LifeBuoy,
  Lock,
  Mail,
  MessageSquareWarning,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
} from "lucide-react";
import { SupportFaqAccordion } from "./support-faq-accordion";
import { SupportTicketForm } from "./support-ticket-form";

export const metadata: Metadata = {
  title: "Supporto e Assistenza",
  description:
    "Centro assistenza ufficiale di Barber & Dragons per il sito web barberanddragons.com e l'app mobile Barber & Dragons Mobile (iOS e Android): accesso, notifiche, segnalazioni Whisper, privacy e cancellazione account.",
  alternates: {
    canonical: "https://barberanddragons.com/support",
  },
};

const TOC_ITEMS = [
  { id: "canali-ufficiali", label: "Canali di contatto e tempi di risposta" },
  { id: "accesso-e-profilo", label: "Accesso, Google / Apple e sicurezza account" },
  { id: "app-mobile", label: "App mobile iOS e Android, notifiche e QR" },
  { id: "moderazione-whisper", label: "Segnalazioni abuso e blocchi Whisper" },
  { id: "cancellazione-e-privacy", label: "Eliminazione account e diritti GDPR" },
  { id: "faq", label: "Domande frequenti (FAQ)" },
  { id: "invia-richiesta", label: "Invia una richiesta di assistenza" },
] as const;

const focusRingClass =
  "rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-light";

export default function SupportPage() {
  return (
    <main className="min-h-screen bg-guild-void text-parchment-100">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <article className="space-y-12">
          {/* INTESTAZIONE CENTRO SUPPORTO */}
          <header className="card-guild-stone rounded-2xl p-6 sm:p-8 md:p-10">
            <div className="corner-ornament-tl" aria-hidden="true" />
            <div className="corner-ornament-tr" aria-hidden="true" />
            <div className="corner-ornament-bl" aria-hidden="true" />
            <div className="corner-ornament-br" aria-hidden="true" />

            <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-widest text-brass-light">
              <LifeBuoy className="h-4 w-4 text-brass-base" aria-hidden="true" />
              <span>Centro Assistenza Ufficiale · Sito Web &amp; App Mobile</span>
            </div>

            <h1 className="mt-3 font-serif text-3xl font-bold tracking-tight text-gold-relief sm:text-4xl md:text-5xl">
              Supporto di Barber &amp; Dragons
            </h1>

            <p className="mt-4 max-w-3xl text-base leading-relaxed text-parchment-200 sm:text-lg">
              Punto di riferimento unico per ricevere assistenza tecnica, gestire il tuo profilo,
              segnalare contenuti nei Sussurri o richiedere supporto sui dati personali per{" "}
              <strong className="font-semibold text-parchment-100">barberanddragons.com</strong> e per
              l&apos;applicazione{" "}
              <strong className="font-semibold text-parchment-100">Barber &amp; Dragons Mobile</strong>{" "}
              (iPhone e Android).
            </p>

            <dl className="mt-6 grid gap-4 border-t border-guild-border/80 pt-6 text-sm sm:grid-cols-3">
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">
                  Email diretta supporto
                </dt>
                <dd className="mt-1 font-mono font-medium text-brass-light">
                  <a
                    href="mailto:barberanddragons@gmail.com"
                    className={`underline underline-offset-4 ${focusRingClass}`}
                  >
                    barberanddragons@gmail.com
                  </a>
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">
                  Perimetro coperto
                </dt>
                <dd className="mt-1 font-medium text-parchment-100">
                  Web + iOS e Android (<span className="font-mono text-xs text-parchment-300">com.barberanddragons.mobile</span>)
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">
                  Impegno di evasione
                </dt>
                <dd className="mt-1 font-medium text-emerald-300">
                  Presa in carico diretta · Max 30 giorni GDPR
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-3 border-t border-guild-border/80 pt-6">
              <a
                href="#invia-richiesta"
                className={`btn-wax-seal support-touch-control inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-parchment-100 ${focusRingClass}`}
              >
                <Mail className="h-4 w-4 text-brass-light" aria-hidden="true" />
                <span>Scrivi al supporto</span>
              </a>
              <Link
                href="/forgot-password"
                className={`support-touch-control inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-brass-base/40 bg-guild-oak px-4 py-2.5 text-sm font-semibold text-brass-light transition hover:border-brass-base hover:bg-brass-base/15 ${focusRingClass}`}
              >
                <KeyRound className="h-4 w-4 text-brass-base" aria-hidden="true" />
                <span>Recupero password</span>
              </Link>
              <Link
                href="/delete-account"
                className={`support-touch-control inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-crimson-light/50 bg-crimson-dark/45 px-4 py-2.5 text-sm font-semibold text-parchment-100 transition hover:bg-crimson-base/60 ${focusRingClass}`}
              >
                <Trash2 className="h-4 w-4 text-brass-light" aria-hidden="true" />
                <span>Eliminazione account</span>
              </Link>
              <Link
                href="/privacy"
                className={`support-touch-control inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-guild-border-light bg-guild-stone px-4 py-2.5 text-sm font-medium text-parchment-200 transition hover:border-brass-base/50 hover:text-parchment-100 ${focusRingClass}`}
              >
                <ShieldCheck className="h-4 w-4 text-brass-base" aria-hidden="true" />
                <span>Informativa Privacy</span>
              </Link>
            </div>
          </header>

          {/* INDICE RAPIDO */}
          <nav
            aria-label="Indice del centro supporto"
            className="rounded-xl border border-guild-border bg-guild-stone/80 p-5 sm:p-6"
          >
            <p className="font-serif text-sm font-semibold uppercase tracking-wider text-brass-light">
               Percorsi rapidi di assistenza
            </p>
            <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {TOC_ITEMS.map((item, idx) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className={`inline-flex min-h-[36px] items-center gap-2 py-1 text-parchment-200 transition hover:text-brass-light ${focusRingClass}`}
                  >
                    <span className="font-mono text-xs text-brass-base">
                      {String(idx + 1).padStart(2, "0")}.
                    </span>
                    <span className="underline decoration-guild-border-light underline-offset-4 hover:decoration-brass-base">
                      {item.label}
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          {/* 1. CANALI DI CONTATTO E SLA */}
          <section id="canali-ufficiali" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              1. Canali di contatto e tempi di risposta
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-5 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                L&apos;assistenza tecnica, la moderazione della community e la gestione delle richieste
                sull&apos;account sono curate direttamente dall&apos;amministratore e Titolare del
                progetto <strong className="font-semibold text-parchment-100">Barber &amp; Dragons</strong>:
              </p>

              <dl className="grid gap-4 rounded-lg border border-guild-border/80 bg-guild-void/60 p-4 sm:grid-cols-3">
                <div>
                  <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">
                    Referente e Admin
                  </dt>
                  <dd className="mt-1 font-semibold text-parchment-100">Alessandro Petricciuolo</dd>
                  <dd className="text-xs text-parchment-300">Provincia di Napoli (NA), Italia</dd>
                </div>
                <div>
                  <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">
                    Casella ufficiale
                  </dt>
                  <dd className="mt-1">
                    <a
                      href="mailto:barberanddragons@gmail.com"
                      className={`font-mono text-sm text-brass-light underline underline-offset-4 ${focusRingClass}`}
                    >
                      barberanddragons@gmail.com
                    </a>
                  </dd>
                  <dd className="mt-0.5 text-xs text-parchment-300">
                    Oppure compila il modulo in fondo a questa pagina
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">
                    Finestre di riscontro
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-semibold text-parchment-100">
                    <Clock className="h-4 w-4 shrink-0 text-brass-base" aria-hidden="true" />
                    <span>24–72 ore lavorative</span>
                  </dd>
                  <dd className="mt-0.5 text-xs text-parchment-300">
                    Entro 30 giorni per cancellazione account e istanze GDPR
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col gap-3 rounded-lg border border-brass-base/35 bg-guild-oak/75 p-4 sm:flex-row sm:items-start">
                <Lock className="h-5 w-5 shrink-0 text-brass-base sm:mt-0.5" aria-hidden="true" />
                <div className="space-y-1 text-sm leading-6">
                  <p className="font-semibold text-parchment-100">Regola di sicurezza sulle credenziali</p>
                  <p className="text-parchment-200">
                    Lo staff di Barber &amp; Dragons <strong className="font-semibold text-parchment-100">non ti chiederà mai la password</strong>,
                    codici di verifica via email o token di accesso. Per aiutarci a individuare il tuo
                    profilo, indica unicamente l&apos;indirizzo email di registrazione o il tuo nickname.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 2. ACCESSO, SOCIAL LOGIN E SICUREZZA ACCOUNT */}
          <section id="accesso-e-profilo" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              2. Accesso, Google / Apple e sicurezza dell&apos;account
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-3 text-sm leading-7 text-parchment-200">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="h-5 w-5 text-brass-base shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-lg font-bold text-parchment-100">
                    Registrazione 18+ e password
                  </h3>
                </div>
                <p>
                  L&apos;iscrizione a Barber &amp; Dragons è riservata ai maggiorenni (
                  <strong className="font-semibold text-parchment-100">18+</strong>) e avviene sul sito web
                  con email e data di nascita. Se non riesci ad accedere o vuoi ruotare la tua password,
                  usa la pagina{" "}
                  <Link
                    href="/forgot-password"
                    className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                  >
                    Recupero password
                  </Link>{" "}
                  per ricevere un link di reimpostazione immediato.
                </p>
              </div>

              <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-3 text-sm leading-7 text-parchment-200">
                <div className="flex items-center gap-2.5">
                  <UserCheck className="h-5 w-5 text-brass-base shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-lg font-bold text-parchment-100">
                    Accedi con Google e Sign in with Apple
                  </h3>
                </div>
                <p>
                  L&apos;accesso rapido con <strong className="font-semibold text-parchment-100">Google</strong>{" "}
                  (Web e App) e <strong className="font-semibold text-parchment-100">Apple</strong> (iOS) è
                  abilitato per gli account già registrati. Su iPhone puoi collegare il tuo Apple ID —
                  anche usando <em>«Nascondi la mia email»</em> — entrando prima con email e aprendo{" "}
                  <em>Profilo → Account → Collega account Apple</em>.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 text-sm leading-7 text-parchment-200">
              <p>
                Dalla sezione{" "}
                <Link
                  href="/profile"
                  className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                >
                  Impostazioni profilo
                </Link>{" "}
                puoi inoltre modificare in autonomia nickname, avatar sbloccati, visibilità pubblica nella
                Classifica Eroi (<code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">is_player_public</code>),
                ricezione di avvisi email automatici e adesione al gruppo organizzativo WhatsApp.
              </p>
            </div>
          </section>

          {/* 3. APP MOBILE IOS E ANDROID */}
          <section id="app-mobile" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              3. App mobile iOS e Android, notifiche e telecomando QR
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-5 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                L&apos;applicazione nativa <strong className="font-semibold text-parchment-100">Barber &amp; Dragons Mobile</strong>{" "}
                (<code className="rounded bg-guild-oak px-1.5 py-0.5 font-mono text-xs text-brass-light">com.barberanddragons.mobile</code>)
                è progettata per smartphone <strong className="font-semibold text-parchment-100">iPhone (iOS)</strong>{" "}
                e <strong className="font-semibold text-parchment-100">Android</strong> (il layout tablet/iPad
                non è supportato nell&apos;attuale rilascio). In caso di anomalie sui permessi del
                dispositivo, segui queste verifiche rapide:
              </p>

              <ul role="list" className="grid gap-4 list-none p-0 md:grid-cols-3">
                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4 space-y-2">
                  <div className="flex items-center gap-2 font-serif font-semibold text-parchment-100">
                    <Bell className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>Notifiche push</span>
                  </div>
                  <p className="text-xs leading-6 text-parchment-300">
                    Attiva o disattiva separatamente gli avvisi per <em>Sussurri</em> e <em>Sessioni</em> in{" "}
                    <em>Profilo → Account</em>. Se le push non arrivano, verifica il permesso nelle
                    impostazioni di sistema del telefono e assicurati che gli avvisi generali non siano
                    disabilitati sul sito web.
                  </p>
                </li>

                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4 space-y-2">
                  <div className="flex items-center gap-2 font-serif font-semibold text-parchment-100">
                    <Camera className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>Fotocamera e QR GM</span>
                  </div>
                  <p className="text-xs leading-6 text-parchment-300">
                    La fotocamera è impiegata solo su richiesta del Game Master per leggere in locale il QR
                    di abbinamento al GM Screen. Se la fotocamera è negata, puoi sempre collegare il
                    telecomando inserendo manualmente l&apos;indirizzo della sessione.
                  </p>
                </li>

                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4 space-y-2">
                  <div className="flex items-center gap-2 font-serif font-semibold text-parchment-100">
                    <Smartphone className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>Sincronizzazione e cache</span>
                  </div>
                  <p className="text-xs leading-6 text-parchment-300">
                    La Taverna mobile sincronizza automaticamente personalizzazioni e progressi appena
                    torna la connessione. Il tracker locale salva i turni in modo sicuro sul singolo
                    dispositivo: evita di disinstallare l&apos;app durante un incontro non ancora chiuso.
                  </p>
                </li>
              </ul>
            </div>
          </section>

          {/* 4. MODERAZIONE WHISPER E SEGNALAZIONI ABUSO */}
          <section id="moderazione-whisper" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              4. Segnalazioni di abuso, blocchi Whisper e tutela della community
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-4 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                Prima di inviare il primo Sussurro (Whisper), ogni partecipante accetta le regole di
                condotta della community. Hai sempre a disposizione strumenti immediati di autotutela e
                segnalazione:
              </p>

              <ol className="list-decimal space-y-2.5 pl-5">
                <li>
                  <strong className="font-semibold text-parchment-100">Segnalazione in-app di un messaggio:</strong>{" "}
                  apri la conversazione Whisper sull&apos;app mobile, tocca{" "}
                  <strong className="font-semibold text-parchment-100">«Segnala o blocca»</strong> e scegli{" "}
                  <em>Segnala</em>. La segnalazione viene registrata per la revisione dell&apos;Admin, che
                  può rimuovere il contenuto inappropriato sia dalla conversazione sia dalla memoria di
                  campagna.
                </li>
                <li>
                  <strong className="font-semibold text-parchment-100">Blocco bidirezionale istantaneo:</strong>{" "}
                  toccando <em>Segnala o blocca → Blocca → Blocca account</em> impedisci immediatamente
                  l&apos;invio di nuovi sussurri in entrambe le direzioni tra te e l&apos;account bloccato.
                  Puoi consultare o rimuovere i blocchi attivi in{" "}
                  <em>Profilo → Account → Account bloccati nei sussurri</em>.
                </li>
                <li>
                  <strong className="font-semibold text-parchment-100">Segnalazione diretta allo staff:</strong>{" "}
                  per episodi avvenuti fuori dai Whisper, comportamenti scorretti al tavolo o violazioni
                  della sicurezza, compila il modulo in questa pagina selezionando l&apos;ambito{" "}
                  <em>«Segnalazione Abuso / Whisper»</em> oppure scrivi a{" "}
                  <a
                    href="mailto:barberanddragons@gmail.com"
                    className={`font-mono text-brass-light underline underline-offset-4 ${focusRingClass}`}
                  >
                    barberanddragons@gmail.com
                  </a>
                  .
                </li>
              </ol>
            </div>
          </section>

          {/* 5. CANCELLAZIONE ACCOUNT E DIRITTI PRIVACY */}
          <section id="cancellazione-e-privacy" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              5. Eliminazione dell&apos;account e diritti sulla privacy (GDPR)
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-4 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                Puoi richiedere in qualsiasi momento la cancellazione definitiva del tuo account e dei dati
                personali associati attraverso due percorsi ufficiali:
              </p>

              <ul role="list" className="grid gap-3 list-none p-0 sm:grid-cols-2">
                <li className="flex items-start gap-2.5 rounded-lg border border-guild-border/75 bg-guild-void/55 p-4">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-brass-base" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-parchment-100">Dal Sito Web:</strong> accedi alla
                    pagina dedicata{" "}
                    <Link
                      href="/delete-account"
                      className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                    >
                      Eliminazione account
                    </Link>{" "}
                    e premi <em>«Invia richiesta di cancellazione»</em>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-lg border border-guild-border/75 bg-guild-void/55 p-4">
                  <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-brass-base" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-parchment-100">Dall&apos;App Mobile (iOS e Android):</strong>{" "}
                    apri <em>Profilo → Account</em> e seleziona{" "}
                    <em>«Richiedi eliminazione account»</em>.
                  </span>
                </li>
              </ul>

              <div className="flex flex-col gap-3 rounded-lg border border-crimson-light/35 bg-crimson-dark/25 p-4 sm:flex-row sm:items-start">
                <ShieldAlert className="h-5 w-5 shrink-0 text-brass-light sm:mt-0.5" aria-hidden="true" />
                <div className="space-y-1 text-sm leading-6 text-parchment-200">
                  <p className="font-semibold text-parchment-100">
                    Cosa avviene dopo l&apos;invio della richiesta
                  </p>
                  <p>
                    La richiesta viene registrata in stato protetto per prevenire cancellazioni accidentali
                    ed è completata dall&apos;Admin entro{" "}
                    <strong className="font-semibold text-parchment-100">30 giorni</strong> tramite
                    transazione atomica: eliminazione dell&apos;account e del profilo, rimozione token push
                    e preferenze, revoca dell&apos;eventuale autorizzazione <em>Sign in with Apple</em>,
                    scollegamento dei personaggi (con eventuale passaggio all&apos;Admin delle campagne
                    condotte come GM per tutelare gli altri giocatori) e invio di un&apos;email di conferma
                    finale. Se non riesci più ad accedere al profilo, puoi richiedere assistenza anche via
                    email a{" "}
                    <a
                      href="mailto:barberanddragons@gmail.com"
                      className={`font-mono text-brass-light underline underline-offset-4 ${focusRingClass}`}
                    >
                      barberanddragons@gmail.com
                    </a>
                    .
                  </p>
                </div>
              </div>

              <p className="text-sm text-parchment-300">
                Per consultare la mappa completa dei dati trattati, i tempi di conservazione e le modalità
                di esercizio dei diritti di accesso, rettifica, portabilità e opposizione (Artt. 15–22
                GDPR), visita l&apos;
                <Link
                  href="/privacy"
                  className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                >
                  Informativa Privacy
                </Link>
                .
              </p>
            </div>
          </section>

          {/* 6. DOMANDE FREQUENTI */}
          <section id="faq" className="scroll-mt-24 space-y-4">
            <div className="flex items-center gap-2.5">
              <HelpCircle className="h-6 w-6 text-brass-base shrink-0" aria-hidden="true" />
              <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
                6. Domande frequenti (FAQ)
              </h2>
            </div>
            <SupportFaqAccordion />
          </section>

          {/* 7. MODULO DI SUPPORTO DIRETTO */}
          <section id="invia-richiesta" className="scroll-mt-24 space-y-4">
            <div className="card-guild-stone rounded-2xl p-6 sm:p-8">
              <div className="corner-ornament-tl" aria-hidden="true" />
              <div className="corner-ornament-tr" aria-hidden="true" />
              <div className="corner-ornament-bl" aria-hidden="true" />
              <div className="corner-ornament-br" aria-hidden="true" />

              <div className="mb-6 space-y-2 border-b border-guild-border/80 pb-5">
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-brass-light">
                  <MessageSquareWarning className="h-4 w-4 text-brass-base" aria-hidden="true" />
                  <span>Ticket diretto allo staff</span>
                </div>
                <h2
                  id="modulo-supporto-heading"
                  className="font-serif text-2xl font-bold text-brass-light sm:text-3xl"
                >
                  7. Invia una richiesta di assistenza
                </h2>
                <p className="text-sm leading-6 text-parchment-200 sm:text-base">
                  Seleziona l&apos;ambito della richiesta e compila il modulo: il messaggio arriva
                  direttamente alla casella di supporto con risposta sul tuo indirizzo email. Per richieste
                  generiche o collaborazioni resta disponibile anche il{" "}
                  <Link
                    href="/contatti"
                    className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                  >
                    Modulo Contatti
                  </Link>
                  .
                </p>
              </div>

              <SupportTicketForm />
            </div>
          </section>

          {/* FOOTER ARTICOLO */}
          <footer className="border-t border-guild-border pt-6 text-xs leading-6 text-parchment-400">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <p>
                Barber &amp; Dragons · Centro assistenza ufficiale pubblicato su{" "}
                <span className="font-mono text-parchment-200">barberanddragons.com/support</span>.
              </p>
              <div className="flex flex-wrap gap-4">
                <Link
                  href="/privacy"
                  className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                >
                  Informativa Privacy
                </Link>
                <Link
                  href="/contatti"
                  className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                >
                  Modulo Contatti
                </Link>
                <Link
                  href="/delete-account"
                  className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                >
                  Eliminazione account
                </Link>
              </div>
            </div>
          </footer>
        </article>
      </div>
    </main>
  );
}
