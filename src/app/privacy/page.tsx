import type { Metadata } from "next";
import Link from "next/link";
import {
  Bell,
  Camera,
  CheckCircle2,
  Cookie,
  Database,
  ExternalLink,
  FileCheck2,
  Globe,
  Lock,
  Mail,
  MessageSquareWarning,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Informativa Privacy",
  description:
    "Informativa sul trattamento dei dati personali (Art. 13 GDPR) per il sito web barberandragons.com e l'applicazione mobile Barber & Dragons Mobile (iOS e Android).",
  alternates: {
    canonical: "https://barberandragons.com/privacy",
  },
};

const TOC_ITEMS = [
  { id: "titolare-e-ambito", label: "Titolare del trattamento e ambito" },
  { id: "requisito-eta", label: "Requisito di maggiore età (18+)" },
  { id: "mappa-dati", label: "Mappa dei dati trattati, finalità e tempi" },
  { id: "app-mobile-permessi", label: "App mobile, permessi dispositivo e notifiche" },
  { id: "controlli-consenso", label: "Controlli privacy e consensi nel codice" },
  { id: "fornitori-trasferimenti", label: "Fornitori tecnici e trasferimenti dati" },
  { id: "cancellazione-account", label: "Procedura di cancellazione account" },
  { id: "diritti-gdpr", label: "Diritti dell'interessato e reclamo" },
  { id: "cookie-storage", label: "Cookie, storage locale e preferenze" },
] as const;

type DataMapRow = {
  category: string;
  fieldsAndStore: string;
  purpose: string;
  legalBasis: string;
  retentionAndDelete: string;
};

const DATA_MAP_ROWS: DataMapRow[] = [
  {
    category: "Account, credenziali e verifica età",
    fieldsAndStore:
      "Indirizzo email (o email relay Apple), hash della password, nome, cognome, numero di cellulare, data di nascita, ID utente e identità OAuth Google/Apple, token di revoca Apple cifrato (auth.users, profiles, apple_sign_in_tokens).",
    purpose:
      "Registrazione e autenticazione su sito e app mobile, verifica obbligatoria della maggiore età (18+), recupero credenziali, sicurezza dell'account e comunicazioni di servizio.",
    legalBasis:
      "Esecuzione del servizio richiesto dall'utente (Art. 6.1.b GDPR) e legittimo interesse alla sicurezza degli accessi e tutela dei minori (Art. 6.1.f GDPR).",
    retentionAndDelete:
      "Conservati per la durata dell'account. Eliminati nella transazione di cancellazione entro 30 giorni dalla richiesta; i token Apple vengono revocati presso Apple e l'email nella ricevuta tecnica viene azzerata subito dopo l'invio della conferma.",
  },
  {
    category: "Profilo pubblico e preferenze granulari",
    fieldsAndStore:
      "Nickname, avatar sbloccato in galleria, flag visibilità Classifica Eroi (is_player_public), blocco avvisi email automatici (notifications_disabled), adesione community WhatsApp (whatsapp_opt_in) in profiles.",
    purpose:
      "Personalizzazione del profilo giocatore, partecipazione facoltativa alla Hall of Fame pubblica e gestione puntuale delle comunicazioni organizzative.",
    legalBasis:
      "Esecuzione del servizio (Art. 6.1.b GDPR) per nickname/avatar di gioco; consenso e scelta esplicita revocabile in ogni momento (Art. 6.1.a GDPR) per visibilità pubblica, email automatiche e WhatsApp.",
    retentionAndDelete:
      "Modificabili o disattivabili in autonomia in tempo reale dalla pagina profilo; rimossi integralmente alla cancellazione dell'account.",
  },
  {
    category: "Campagne, sessioni, schede PG e Taverna",
    fieldsAndStore:
      "Iscrizioni a campagne e sessioni, presenze, feedback post-sessione, schede personaggio D&D 5e, stato Taverna/personalizzazione eroe e conferma lettura guide (campaign_members, session_signups, session_feedback, campaign_characters, tamagotchi_state, campaign_guide_reads).",
    purpose:
      "Organizzazione dei tavoli dal vivo, prenotazione sessioni, consultazione Wiki/Mappe, sincronizzazione scheda PG tra Web, App e GM Screen live.",
    legalBasis:
      "Esecuzione del servizio della community richiesto dall'utente (Art. 6.1.b GDPR).",
    retentionAndDelete:
      "Conservati finché l'account resta attivo. Alla cancellazione dell'account i legami personali (es. assegnazione del PG) vengono scollegati o rimossi; eventuali campagne e sessioni condotte come Game Master sono trasferite all'account Admin per preservare lo storico di gioco degli altri partecipanti.",
  },
  {
    category: "Sussurri (Whisper), blocchi e moderazione",
    fieldsAndStore:
      "Messaggi privati di campagna tra giocatori e GM, allegati dedicati, accettazione regole d'uso, blocchi reciproci e segnalazioni di abuso (secret_whispers, whisper_rules_acceptances, whisper_user_blocks, whisper_reports).",
    purpose:
      "Comunicazioni riservate legate alla campagna, tutela dei partecipanti tramite blocco immediato bidirezionale e revisione delle segnalazioni da parte dell'amministratore.",
    legalBasis:
      "Esecuzione del servizio (Art. 6.1.b GDPR) e legittimo interesse alla sicurezza della community e prevenzione abusi (Art. 6.1.f GDPR).",
    retentionAndDelete:
      "I sussurri rimossi in sede di moderazione vengono cancellati anche dall'indice di memoria campagna. Blocchi e accettazioni regole vengono eliminati in cascata con l'account; le segnalazioni aperte vengono definite prima del completamento della cancellazione.",
  },
  {
    category: "Notifiche push mobile",
    fieldsAndStore:
      "Token push Expo (ExpoPushToken), piattaforma (iOS/Android), stato abilitazione e preferenze per sussurri e sessioni, coda tecnica di invio (mobile_push_devices, mobile_push_jobs).",
    purpose:
      "Invio di notifiche push opzionali per nuovi sussurri e aggiornamenti o promemoria delle sessioni a cui l'utente è iscritto.",
    legalBasis:
      "Consenso espresso tramite permesso del sistema operativo e impostazioni in-app (Art. 6.1.a GDPR), verificato prima di ogni accodamento.",
    retentionAndDelete:
      "I record della coda tecnica (mobile_push_jobs) sono cancellati automaticamente dopo 7 giorni (e ignorati se pendenti da oltre 24 ore). I token dispositivo sono revocabili dall'app e rimossi in cascata all'eliminazione dell'account.",
  },
  {
    category: "Strumenti AI assistivi per Game Master",
    fieldsAndStore:
      "Testo del comando tattico o prompt creativo del GM, riepilogo sintetico dei combattenti/entità di gioco e contabilità tecnica dei consumi (ai_budget_ledger_entries).",
    purpose:
      "Interpretazione opzionale di comandi sul GM Screen e supporto alla redazione di testi o illustrazioni fantasy per i Game Master.",
    legalBasis:
      "Esecuzione di funzionalità opzionali attivate dal GM (Art. 6.1.b GDPR) e legittimo interesse alla gestione dei limiti operativi (Art. 6.1.f GDPR).",
    retentionAndDelete:
      "Minimizzazione alla fonte: i prompt contengono dati di gioco e non includono email, numeri di telefono o anagrafiche civili degli utenti. Alla cancellazione dell'account, eventuali riferimenti nei registri di budget AI vengono resi anonimi (user_id impostato a NULL).",
  },
  {
    category: "Assistenza, modulo Contatti e log tecnici",
    fieldsAndStore:
      "Nome, email, oggetto e testo inviati tramite il modulo Contatti; log tecnici di sicurezza/infrastruttura (richieste HTTP, IP tecnico, errori applicativi); avvisi operativi interni per lo staff.",
    purpose:
      "Risposta alle richieste di supporto, invio email transazionali (reset password, conferme), prevenzione usi illeciti e coordinamento organizzativo delle sessioni.",
    legalBasis:
      "Esecuzione di misure precontrattuali o di supporto richieste dall'interessato (Art. 6.1.b GDPR) e legittimo interesse alla sicurezza informatica e organizzazione interna (Art. 6.1.f GDPR).",
    retentionAndDelete:
      "Le comunicazioni di assistenza sono conservate per il tempo necessario a evadere la richiesta e gestire eventuali seguiti (massimo 12 mesi salvo contenziosi). I log infrastrutturali seguono le finestre di rotazione dei provider di hosting.",
  },
];

const focusRingClass =
  "rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-light";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-guild-void text-parchment-100">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <article className="space-y-12">
          {/* INTESTAZIONE DOCUMENTO */}
          <header className="card-guild-stone rounded-2xl p-6 sm:p-8 md:p-10">
            <div className="corner-ornament-tl" aria-hidden="true" />
            <div className="corner-ornament-tr" aria-hidden="true" />
            <div className="corner-ornament-bl" aria-hidden="true" />
            <div className="corner-ornament-br" aria-hidden="true" />

            <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-widest text-brass-light">
              <ShieldCheck className="h-4 w-4 text-brass-base" aria-hidden="true" />
              <span>Informativa sul trattamento dei dati personali · Art. 13 GDPR</span>
            </div>

            <h1 className="mt-3 font-serif text-3xl font-bold tracking-tight text-gold-relief sm:text-4xl md:text-5xl">
              Informativa Privacy di Barber &amp; Dragons
            </h1>

            <p className="mt-4 max-w-3xl text-base leading-relaxed text-parchment-200 sm:text-lg">
              Questa pagina descrive in modo trasparente e verificabile quali dati personali raccogliamo su{" "}
              <strong className="font-semibold text-parchment-100">barberandragons.com</strong> e nell&apos;applicazione{" "}
              <strong className="font-semibold text-parchment-100">Barber &amp; Dragons Mobile</strong> (iOS e Android),
              dove vengono archiviati, quali controlli tecnici proteggono le tue scelte e come esercitare i tuoi diritti,
              inclusa la cancellazione completa dell&apos;account.
            </p>

            <dl className="mt-6 grid gap-4 border-t border-guild-border/80 pt-6 text-sm sm:grid-cols-3">
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">Ultimo aggiornamento</dt>
                <dd className="mt-1 font-medium text-parchment-100">
                  <time dateTime="2026-11-30">30 novembre 2026</time>
                </dd>
              </div>
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">Perimetro tecnico</dt>
                <dd className="mt-1 font-medium text-parchment-100">Sito Web + App iOS e Android</dd>
              </div>
              <div>
                <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">Tracciamento pubblicitario</dt>
                <dd className="mt-1 font-medium text-emerald-300">Nessuna vendita dati · Zero ADS terze parti</dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-3 border-t border-guild-border/80 pt-6">
              <Link
                href="/delete-account"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-crimson-light/50 bg-crimson-dark/50 px-4 py-2.5 text-sm font-semibold text-parchment-100 transition hover:bg-crimson-base/60 ${focusRingClass}`}
              >
                <Trash2 className="h-4 w-4 text-brass-light" aria-hidden="true" />
                <span>Eliminazione account</span>
              </Link>
              <Link
                href="/support"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-brass-base/40 bg-guild-oak px-4 py-2.5 text-sm font-semibold text-brass-light transition hover:border-brass-base hover:bg-brass-base/15 ${focusRingClass}`}
              >
                <Mail className="h-4 w-4 text-brass-base" aria-hidden="true" />
                <span>Canale di supporto</span>
              </Link>
              <Link
                href="/profile"
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-guild-border-light bg-guild-stone px-4 py-2.5 text-sm font-medium text-parchment-200 transition hover:border-brass-base/50 hover:text-parchment-100 ${focusRingClass}`}
              >
                <UserCheck className="h-4 w-4 text-brass-base" aria-hidden="true" />
                <span>Impostazioni profilo</span>
              </Link>
            </div>
          </header>

          {/* INDICE RAPIDO */}
          <nav
            aria-label="Indice dell'informativa"
            className="rounded-xl border border-guild-border bg-guild-stone/80 p-5 sm:p-6"
          >
            <p className="font-serif text-sm font-semibold uppercase tracking-wider text-brass-light">
              Indice dei contenuti
            </p>
            <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {TOC_ITEMS.map((item, idx) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    className={`inline-flex min-h-[36px] items-center gap-2 py-1 text-parchment-200 transition hover:text-brass-light ${focusRingClass}`}
                  >
                    <span className="font-mono text-xs text-brass-base">{String(idx + 1).padStart(2, "0")}.</span>
                    <span className="underline decoration-guild-border-light underline-offset-4 hover:decoration-brass-base">
                      {item.label}
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          {/* 1. TITOLARE E AMBITO */}
          <section id="titolare-e-ambito" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              1. Titolare del trattamento e ambito di applicazione
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-4 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                Il Titolare del trattamento dei dati personali ai sensi del Regolamento (UE) 2016/679 (&ldquo;GDPR&rdquo;) e
                del D.Lgs. 196/2003 (così come modificato dal D.Lgs. 101/2018) per il progetto e la community{" "}
                <strong className="font-semibold text-parchment-100">Barber &amp; Dragons</strong> è:
              </p>
              <dl className="grid gap-4 rounded-lg border border-guild-border/80 bg-guild-void/60 p-4 sm:grid-cols-2">
                <div>
                  <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">Titolare del trattamento</dt>
                  <dd className="mt-1 font-semibold text-parchment-100">Alessandro Petricciuolo</dd>
                  <dd className="text-sm text-parchment-300">Ambito territoriale: Provincia di Napoli (NA), Italia</dd>
                </div>
                <div>
                  <dt className="font-mono text-xs uppercase tracking-wider text-parchment-400">Contatto Privacy e Diritti GDPR</dt>
                  <dd className="mt-1">
                    <a
                      href="mailto:barberanddragons@gmail.com"
                      className={`font-mono text-sm font-semibold text-brass-light underline underline-offset-4 hover:text-brass-base ${focusRingClass}`}
                    >
                      barberanddragons@gmail.com
                    </a>
                  </dd>
                  <dd className="mt-1 text-sm text-parchment-300">
                    Oppure tramite il{" "}
                    <Link href="/contatti" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
                      Modulo Contatti
                    </Link>
                  </dd>
                </div>
              </dl>
              <p>
                La presente informativa si applica a tutte le funzionalità della piattaforma web{" "}
                <code className="rounded bg-guild-oak px-1.5 py-0.5 font-mono text-xs text-brass-light">
                  https://barberandragons.com
                </code>{" "}
                e dell&apos;app nativa <strong className="font-semibold text-parchment-100">Barber &amp; Dragons Mobile</strong>{" "}
                (identificativo pacchetto{" "}
                <code className="rounded bg-guild-oak px-1.5 py-0.5 font-mono text-xs text-brass-light">
                  com.barberanddragons.mobile
                </code>{" "}
                per iOS e Android), destinata alla gestione delle campagne D&amp;D 5e, delle sessioni dal vivo, delle schede
                personaggio e delle comunicazioni di campagna della community.
              </p>
            </div>
          </section>

          {/* 2. REQUISITO MAGGIORE ETA */}
          <section id="requisito-eta" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              2. Requisito di maggiore età (18+) e accesso tramite provider terzi
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-3 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                La registrazione a Barber &amp; Dragons è riservata esclusivamente a{" "}
                <strong className="font-semibold text-parchment-100">utenti maggiorenni (almeno 18 anni compiuti)</strong>.
                La data di nascita viene verificata lato client e lato server al momento della creazione dell&apos;account;
                le richieste provenienti da utenti minorenni vengono rifiutate prima della creazione del profilo.
              </p>
              <p>
                Per impedire l&apos;aggiramento della verifica dell&apos;età, i pulsanti{" "}
                <strong className="font-semibold text-parchment-100">Accedi con Google</strong> e{" "}
                <strong className="font-semibold text-parchment-100">Accedi con Apple</strong> (su Web e su App Mobile) sono
                protetti a livello database da un vincolo di pre-autenticazione (<code className="rounded bg-guild-oak px-1.5 py-0.5 font-mono text-xs text-brass-light">hook_restrict_social_signup</code>):
                consentono l&apos;accesso solo a un account già registrato e verificato, oppure al collegamento esplicito
                (anche con funzione <em>Nascondi la mia email</em> di Apple) effettuato dall&apos;utente autenticato nella
                schermata Account dell&apos;app iOS. Qualora venissero individuati dati riferiti a minori di 18 anni inseriti
                con dichiarazioni mendaci, l&apos;account viene rimosso tempestivamente.
              </p>
            </div>
          </section>

          {/* 3. MAPPA DEI DATI (RESPONSIVE DATA TABLE) */}
          <section id="mappa-dati" className="scroll-mt-24 space-y-4">
            <div className="space-y-2">
              <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
                3. Mappa dei dati personali, finalità, basi giuridiche e conservazione
              </h2>
              <p className="text-sm leading-relaxed text-parchment-300 sm:text-base">
                Ogni flusso di dati personali presente nel database e nei servizi collegati è inventariato qui sotto con la
                relativa finalità, base giuridica GDPR, finestra di conservazione e modalità di rimozione.
              </p>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="data-map-caption"
              className="privacy-table-wrapper scrollbar-barber-y rounded-xl border border-guild-border bg-guild-stone/80 shadow-xl"
            >
              <table className="privacy-data-table text-left text-sm">
                <caption
                  id="data-map-caption"
                  className="border-b border-guild-border bg-guild-oak/90 px-4 py-3 text-left font-serif text-xs uppercase tracking-wider text-brass-light"
                >
                  Registro tecnico dei trattamenti di Barber &amp; Dragons (Web e Mobile)
                </caption>
                <thead className="bg-guild-oak text-xs font-semibold uppercase tracking-wider text-brass-light">
                  <tr>
                    <th scope="col" className="border-b border-guild-border px-4 py-3.5 min-w-[190px]">
                      Categoria e dati
                    </th>
                    <th scope="col" className="border-b border-guild-border px-4 py-3.5 min-w-[230px]">
                      Finalità e ambito
                    </th>
                    <th scope="col" className="border-b border-guild-border px-4 py-3.5 min-w-[200px]">
                      Base giuridica (GDPR)
                    </th>
                    <th scope="col" className="border-b border-guild-border px-4 py-3.5 min-w-[240px]">
                      Conservazione e cancellazione
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-guild-border/70 text-parchment-200">
                  {DATA_MAP_ROWS.map((row) => (
                    <tr key={row.category} className="align-top transition-colors hover:bg-guild-oak/40">
                      <th scope="row" className="px-4 py-4 font-semibold text-parchment-100">
                        <span className="block font-serif text-brass-light">{row.category}</span>
                        <span className="mt-1.5 block font-normal text-xs leading-5 text-parchment-300">
                          {row.fieldsAndStore}
                        </span>
                      </th>
                      <td className="px-4 py-4 leading-6">{row.purpose}</td>
                      <td className="px-4 py-4 leading-6 text-parchment-300">{row.legalBasis}</td>
                      <td className="px-4 py-4 leading-6">{row.retentionAndDelete}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-xs leading-5 text-parchment-400">
              <strong className="font-semibold text-parchment-200">Natura del conferimento:</strong> i dati contrassegnati
              come necessari alla registrazione (email, password, nome, cognome, cellulare per il coordinamento dei tavoli
              dal vivo e data di nascita per la verifica 18+) sono indispensabili per creare un profilo attivo; i consensi
              accessori (visibilità nella Classifica Eroi, community WhatsApp, notifiche push, microfono e fotocamera su
              mobile) sono interamente facoltativi e non pregiudicano l&apos;uso delle funzioni principali.
            </p>
          </section>

          {/* 4. APP MOBILE E PERMESSI */}
          <section id="app-mobile-permessi" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              4. Applicazione mobile (iOS e Android) e permessi del dispositivo
            </h2>
            <p className="text-sm leading-relaxed text-parchment-300 sm:text-base">
              L&apos;app <strong className="font-semibold text-parchment-100">Barber &amp; Dragons Mobile</strong> richiede
              esclusivamente i permessi hardware strettamente legati alle funzioni attivate dall&apos;utente e blocca a
              livello di manifesto i permessi di lettura/scrittura della memoria esterna non necessari:
            </p>

            <ul role="list" className="grid gap-4 list-none p-0 md:grid-cols-2">
              <li className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 space-y-2">
                <div className="flex items-center gap-2.5 text-brass-light">
                  <Camera className="h-5 w-5 text-brass-base shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-base font-bold">Fotocamera (lettura QR Telecomando GM)</h3>
                </div>
                <p className="text-sm leading-6 text-parchment-200">
                  Utilizzata unicamente in tempo reale sul dispositivo per scansionare il codice QR di abbinamento al GM
                  Screen. Nessuna immagine o flusso video viene registrato, salvato o trasmesso ai nostri server; viene
                  inviato solo il codice tecnico di accoppiamento della sessione. L&apos;app non accede alla libreria foto
                  personale.
                </p>
              </li>

              <li className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 space-y-2">
                <div className="flex items-center gap-2.5 text-brass-light">
                  <Smartphone className="h-5 w-5 text-brass-base shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-base font-bold">Microfono e riconoscimento vocale (solo GM)</h3>
                </div>
                <p className="text-sm leading-6 text-parchment-200">
                  Funzione facoltativa riservata ai Game Master per dettare comandi rapidi nella Regia. L&apos;elaborazione
                  vocale è delegata al servizio di sistema del telefono (Apple Speech su iOS, Servizi vocali Google su
                  Android), che può elaborare l&apos;audio fuori dal dispositivo secondo i rispettivi termini di piattaforma.
                  Barber &amp; Dragons riceve esclusivamente il testo trascritto quando il GM sceglie di inviare il comando.
                </p>
              </li>

              <li className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 space-y-2">
                <div className="flex items-center gap-2.5 text-brass-light">
                  <Bell className="h-5 w-5 text-brass-base shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-base font-bold">Notifiche Push (Expo, APNs e FCM)</h3>
                </div>
                <p className="text-sm leading-6 text-parchment-200">
                  Attivate solo se autorizzate sul dispositivo. Dalle impostazioni dell&apos;app puoi disabilitare in modo
                  indipendente gli avvisi sui <em>Sussurri</em> o sulle <em>Sessioni</em>; se un utente è bloccato nei
                  Sussurri, il server impedisce anche l&apos;invio di notifiche tra le parti.
                </p>
              </li>

              <li className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 space-y-2">
                <div className="flex items-center gap-2.5 text-brass-light">
                  <Lock className="h-5 w-5 text-brass-base shrink-0" aria-hidden="true" />
                  <h3 className="font-serif text-base font-bold">Archiviazione cifrata sul dispositivo (SecureStore)</h3>
                </div>
                <p className="text-sm leading-6 text-parchment-200">
                  I token di autenticazione e lo stato locale del tracker di combattimento vengono custoditi nell&apos;area
                  cifrata nativa del sistema operativo (Keychain su iOS, Keystore cifrato su Android) tramite{" "}
                  <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">expo-secure-store</code>{" "}
                  e vengono rimossi al logout.
                </p>
              </li>
            </ul>
          </section>

          {/* 5. CONTROLLI TECNICI E PRIVACY BY DESIGN */}
          <section id="controlli-consenso" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              5. Controlli tecnici di sicurezza, minimizzazione e consenso
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-4 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                Le preferenze privacy non vengono solo salvate a database, ma sono applicate direttamente nei punti di
                scrittura e lettura del backend:
              </p>
              <ul className="list-disc space-y-2.5 pl-5">
                <li>
                  <strong className="font-semibold text-parchment-100">Row Level Security (RLS) e separazione ruoli:</strong>{" "}
                  tutte le tabelle applicative su PostgreSQL applicano policy RLS per utente e ruolo. Nelle campagne{" "}
                  <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">long</code> gli
                  attributi riservati al Game Master e i contenuti <em>Solo Admin</em> sono filtrati lato server prima di
                  raggiungere il client Web o Mobile.
                </li>
                <li>
                  <strong className="font-semibold text-parchment-100">Blocco effettivo degli avvisi:</strong> quando attivi{" "}
                  <em>Blocca avvisi automatici</em> in{" "}
                  <Link href="/profile" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
                    Impostazioni profilo
                  </Link>{" "}
                  o disattivi i canali push sull&apos;app, i trigger SQL (<code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">NOT coalesce(notifications_disabled, false)</code>)
                  bloccano alla radice la creazione stessa del job di notifica. Le sole email di sicurezza o risposta diretta
                  (recupero password, conferma cancellazione account) restano attive per tutelare l&apos;account.
                </li>
                <li>
                  <strong className="font-semibold text-parchment-100">Visibilità Hall of Fame disinseribile:</strong>{" "}
                  disattivando l&apos;opzione dedicata nel profilo, il tuo nickname e i tuoi punti esperienza cessano
                  immediatamente di comparire nella classifica pubblica.
                </li>
                <li>
                  <strong className="font-semibold text-parchment-100">Minimizzazione nelle notifiche interne staff:</strong>{" "}
                  alla registrazione di un nuovo account il sistema invia allo staff un avviso operativo privo di nome,
                  indirizzo email o numero di telefono in chiaro, così che i dati identificativi restino confinati nel
                  database protetto e sotto pieno controllo di cancellazione.
                </li>
              </ul>
            </div>
          </section>

          {/* 6. FORNITORI E TRASFERIMENTI */}
          <section id="fornitori-trasferimenti" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              6. Destinatari, fornitori tecnici (Sub-processor) e trasferimenti extra-SEE
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-4 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                I dati personali non vengono mai venduti né ceduti a terzi per scopi commerciali o pubblicitari. All&apos;interno
                della community, gli altri partecipanti vedono esclusivamente i dati funzionali al tavolo di gioco (es.
                nickname, personaggio assegnato, nome del Master o compagni di sessione nelle campagne condivise). Per
                l&apos;erogazione tecnica del servizio ci avvaliamo dei seguenti fornitori infrastrutturali:
              </p>

              <ul role="list" className="grid gap-3 list-none p-0 sm:grid-cols-2">
                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4">
                  <div className="flex items-center gap-2 font-semibold text-parchment-100">
                    <Database className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>Supabase Inc.</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-parchment-300">
                    Database PostgreSQL, autenticazione utenti, Row Level Security e bucket Storage per asset di campagna.
                  </p>
                </li>

                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4">
                  <div className="flex items-center gap-2 font-semibold text-parchment-100">
                    <Globe className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>Vercel Inc.</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-parchment-300">
                    Hosting dell&apos;applicazione web Next.js, API serverless per i client mobile ed erogazione HTTPS.
                  </p>
                </li>

                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4">
                  <div className="flex items-center gap-2 font-semibold text-parchment-100">
                    <Mail className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>Google (Gmail SMTP, OAuth, FCM, Speech)</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-parchment-300">
                    Invio email transazionali e ricezione modulo Contatti, autenticazione opzionale Google Sign-In,
                    consegna notifiche push Android (Firebase Cloud Messaging) e dettatura di sistema Android.
                  </p>
                </li>

                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4">
                  <div className="flex items-center gap-2 font-semibold text-parchment-100">
                    <Smartphone className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>Apple Inc. &amp; Expo (650 Industries)</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-parchment-300">
                    Autenticazione Sign in with Apple (inclusa revoca token), notifiche push iOS (APNs), dettatura di
                    sistema iOS e servizio di dispacciamento push Expo.
                  </p>
                </li>

                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4">
                  <div className="flex items-center gap-2 font-semibold text-parchment-100">
                    <FileCheck2 className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>Cloudflare R2 &amp; Telegram Bot API</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-parchment-300">
                    Archiviazione e distribuzione di mappe, ritratti dei personaggi, documenti PDF di gioco e notifiche
                    operative per lo staff delle sessioni.
                  </p>
                </li>

                <li className="rounded-lg border border-guild-border/80 bg-guild-void/60 p-4">
                  <div className="flex items-center gap-2 font-semibold text-parchment-100">
                    <Cookie className="h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                    <span>OpenRouter, Hugging Face, Spotify &amp; iubenda</span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-parchment-300">
                    Elaborazione prompt AI di gioco attivati dal GM (senza PII utenti), integrazione musicale opzionale
                    Spotify nel GM Screen e gestione widget preferenze cookie sul sito web (iubenda s.r.l.).
                  </p>
                </li>
              </ul>

              <p className="text-xs leading-5 text-parchment-300">
                <strong className="font-semibold text-parchment-100">Trasferimenti fuori dallo Spazio Economico Europeo:</strong>{" "}
                alcuni fornitori tecnologici sopra elencati (es. con sede o sub-infrastrutture negli Stati Uniti) possono
                trattare dati tecnici al di fuori dell&apos;UE/SEE. Tali trasferimenti avvengono nel rispetto del Capo V del
                GDPR, sulla base delle decisioni di adeguatezza della Commissione Europea (es.{" "}
                <span lang="en">EU-U.S. Data Privacy Framework</span> per i soggetti aderenti) e/o delle Clausole
                Contrattuali Tipo (<span lang="en">Standard Contractual Clauses</span>, Art. 46 GDPR).
              </p>
            </div>
          </section>

          {/* 7. PROCEDURA CANCELLAZIONE ACCOUNT */}
          <section id="cancellazione-account" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              7. Procedura verificabile di cancellazione dell&apos;account (Diritto all&apos;oblio)
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-4 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                Puoi richiedere la cancellazione del tuo account in qualsiasi momento sia dal sito web (alla pagina{" "}
                <Link href="/delete-account" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
                  Eliminazione account
                </Link>
                ) sia direttamente dall&apos;app mobile (<em>Profilo → Account → Richiedi eliminazione account</em>). Il
                flusso operativo esegue i seguenti passaggi verificabili:
              </p>

              <ol className="list-decimal space-y-2.5 pl-5">
                <li>
                  <strong className="font-semibold text-parchment-100">Registrazione autenticata della richiesta:</strong>{" "}
                  la richiesta viene protetta in stato <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">pending</code>{" "}
                  per evitare cancellazioni accidentali o non autorizzate e garantire la corretta chiusura di eventuali file
                  posseduti nello Storage o segnalazioni di abuso ancora aperte.
                </li>
                <li>
                  <strong className="font-semibold text-parchment-100">Esecuzione entro 30 giorni in un&apos;unica transazione:</strong>{" "}
                  il Titolare completa l&apos;operazione tramite la procedura atomica{" "}
                  <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">
                    complete_barber_account_deletion
                  </code>{" "}
                  entro 30 giorni dalla ricezione. La transazione elimina la riga <code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">auth.users</code>{" "}
                  e il profilo associato, rimuove a cascata token push, preferenze e blocchi, scollega i personaggi di gioco
                  dall&apos;utente e anonimizza eventuali riferimenti amministrativi.
                </li>
                <li>
                  <strong className="font-semibold text-parchment-100">Continuità per gli altri giocatori:</strong> se
                  l&apos;account da eliminare appartiene a un Game Master, la titolarità tecnica delle campagne e delle
                  sessioni viene preventivamente trasferita all&apos;account Admin affinché i giocatori iscritti non perdano
                  la storia della campagna condivisa.
                </li>
                <li>
                  <strong className="font-semibold text-parchment-100">Revoca Apple e pulizia della ricevuta:</strong> per
                  gli account collegati a <em>Sign in with Apple</em> il server invoca l&apos;API ufficiale Apple di revoca
                  del token e cancella il token cifrato non appena Apple conferma la revoca. Subito dopo l&apos;invio
                  dell&apos;email di conferma cancellazione, anche l&apos;indirizzo email viene cancellato dalla ricevuta di
                  completamento (<code className="rounded bg-guild-oak px-1 py-0.5 font-mono text-xs text-brass-light">confirmation_email = NULL</code>),
                  conservando esclusivamente data e stato anonimo di evasione.
                </li>
              </ol>

              <p className="text-xs leading-5 text-parchment-400">
                Eventuali copie residue nei backup infrastrutturali automatici del database non vengono ripristinate in
                produzione e decadono secondo il ciclo di rotazione tecnica del fornitore cloud.
              </p>
            </div>
          </section>

          {/* 8. DIRITTI DELL'INTERESSATO */}
          <section id="diritti-gdpr" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              8. Diritti dell&apos;interessato (Artt. 15–22 GDPR) e reclamo al Garante
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-4 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>In qualità di interessato puoi esercitare in qualsiasi momento e gratuitamente i seguenti diritti:</p>
              <ul role="list" className="grid gap-3 list-none p-0 sm:grid-cols-2">
                <li className="flex items-start gap-2.5 rounded-lg border border-guild-border/70 bg-guild-void/50 p-3.5">
                  <CheckCircle2 className="mt-1 h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-parchment-100">Accesso ed esportazione (Artt. 15 e 20):</strong>{" "}
                    ottenere conferma dei dati trattati e riceverne copia strutturata e leggibile.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-lg border border-guild-border/70 bg-guild-void/50 p-3.5">
                  <CheckCircle2 className="mt-1 h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-parchment-100">Rettifica (Art. 16):</strong> correggere dati
                    inesatti direttamente da{" "}
                    <Link href="/profile" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
                      Impostazioni profilo
                    </Link>{" "}
                    o contattando il Titolare.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-lg border border-guild-border/70 bg-guild-void/50 p-3.5">
                  <CheckCircle2 className="mt-1 h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-parchment-100">Cancellazione e limitazione (Artt. 17 e 18):</strong>{" "}
                    chiedere l&apos;eliminazione dell&apos;account o la limitazione del trattamento nei casi previsti dalla
                    legge.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-lg border border-guild-border/70 bg-guild-void/50 p-3.5">
                  <CheckCircle2 className="mt-1 h-4 w-4 text-brass-base shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold text-parchment-100">Opposizione e revoca consensi (Artt. 7.3 e 21):</strong>{" "}
                    opporti ai trattamenti basati su legittimo interesse e revocare i consensi facoltativi senza pregiudicare
                    la liceità del trattamento precedente.
                  </span>
                </li>
              </ul>

              <div className="flex flex-col gap-3 rounded-lg border border-brass-base/30 bg-guild-oak/70 p-4 sm:flex-row sm:items-start">
                <MessageSquareWarning className="h-5 w-5 text-brass-base shrink-0 sm:mt-1" aria-hidden="true" />
                <div className="space-y-1 text-sm leading-6">
                  <p className="font-semibold text-parchment-100">Come inviare una richiesta e tempi di riscontro</p>
                  <p className="text-parchment-200">
                    Scrivi a{" "}
                    <a
                      href="mailto:barberanddragons@gmail.com"
                      className={`font-mono text-brass-light underline underline-offset-4 ${focusRingClass}`}
                    >
                      barberanddragons@gmail.com
                    </a>{" "}
                    indicando l&apos;indirizzo email associato al tuo profilo (senza mai inserire password), oppure passa dal{" "}
                    <Link href="/support" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
                      Canale di supporto
                    </Link>
                    . Forniamo riscontro entro <strong className="font-semibold text-parchment-100">30 giorni</strong> dal
                    ricevimento (Art. 12.3 GDPR). Hai inoltre sempre il diritto di proporre reclamo all&apos;autorità di
                    controllo competente, in Italia il{" "}
                    <strong className="font-semibold text-parchment-100">
                      Garante per la protezione dei dati personali
                    </strong>{" "}
                    (
                    <a
                      href="https://www.garanteprivacy.it"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}
                    >
                      www.garanteprivacy.it
                    </a>
                    ).
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 9. COOKIE E STORAGE */}
          <section id="cookie-storage" className="scroll-mt-24 space-y-4">
            <h2 className="font-serif text-2xl font-bold text-brass-light sm:text-3xl">
              9. Cookie, archiviazione locale e gestione preferenze
            </h2>
            <div className="rounded-xl border border-guild-border bg-guild-stone/70 p-5 sm:p-6 space-y-4 text-sm leading-7 text-parchment-200 sm:text-base">
              <p>
                Sul sito web vengono utilizzati <strong className="font-semibold text-parchment-100">cookie tecnici strettamente necessari</strong>{" "}
                al mantenimento della sessione di autenticazione sicura Supabase e al completamento dei flussi di accesso
                OAuth/PKCE, oltre a risorse tipografiche e funzionali d&apos;interfaccia. Nell&apos;app mobile non vengono
                utilizzati cookie pubblicitari né SDK di tracciamento cross-app.
              </p>
              <p>
                Per la gestione granulare del consenso sui cookie e per consultare l&apos;elenco aggiornato degli strumenti
                di tracciamento web gestiti tramite la piattaforma di consenso integrata sul sito, puoi riaprire in qualsiasi
                momento il pulsante flottante delle preferenze (in basso a sinistra sulle pagine web) oppure consultare il
                documento dedicato:
              </p>
              <div>
                <a
                  href="https://www.iubenda.com/privacy-policy/43878034"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-brass-base/45 bg-guild-oak px-4 py-2.5 text-sm font-semibold text-brass-light transition hover:border-brass-base hover:bg-brass-base/15 ${focusRingClass}`}
                >
                  <span>Documento Cookie e Privacy su iubenda</span>
                  <ExternalLink className="h-4 w-4 text-brass-base" aria-hidden="true" />
                </a>
              </div>
            </div>
          </section>

          {/* FOOTER ARTICOLO */}
          <footer className="border-t border-guild-border pt-6 text-xs leading-6 text-parchment-400">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <p>
                Barber &amp; Dragons · Informativa sul trattamento dei dati personali pubblicata su{" "}
                <span className="font-mono text-parchment-200">barberandragons.com/privacy</span>.
              </p>
              <div className="flex flex-wrap gap-4">
                <Link href="/support" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
                  Canale di supporto
                </Link>
                <Link href="/contatti" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
                  Modulo Contatti
                </Link>
                <Link href="/delete-account" className={`text-brass-light underline underline-offset-4 ${focusRingClass}`}>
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
