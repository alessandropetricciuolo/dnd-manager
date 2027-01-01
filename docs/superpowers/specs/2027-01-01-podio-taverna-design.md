# Podio della Taverna e avvisi dei traguardi

Approvato da Alessandro il 1° gennaio 2027, dopo l’anteprima interattiva. Estende `TAV-01`.

## Obiettivo

Dare più importanza alla classifica della Taverna. I primi tre PG si vedono con il loro tamagotchi e i grandi traguardi arrivano a tutta la community.

## Podio

- La classifica resta separata per ogni campagna Long. È una situazione in evoluzione, senza vincitore né premiazione.
- In alto, sempre visibili mentre l’elenco scorre, tre botti di altezza diversa davanti al focolare: 2°, 1°, 3°. Su ogni botte il tamagotchi con l’aspetto scelto dal giocatore. Sotto, nome, punti e stelle.
- Dal quarto posto in giù, l’elenco con i nomi.
- Se il proprio PG è fuori dal podio e la sua riga non è visibile, una barra in basso ne mostra posizione e punti.
- Con la classifica aperta i dati si aggiornano ogni 15 secondi e al ritorno nell’app. I PG si spostano tra le botti quando cambia l’ordine. Cambia anche l’aspetto.
- Se un aggiornamento fallisce, resta l’ultima classifica caricata con un avviso breve.
- A pari punti la posizione è la stessa e l’ordine è alfabetico. Le botti senza PG restano vuote con «Posto libero».
- Con «Riduci movimento» attivo non ci sono animazioni.

## Avvisi

- Soglie: 10.000, 25.000, 50.000, 100.000, poi ogni 50.000.
- Testo: «{PG} di {Campagna} ha raggiunto {punti} punti in Taverna!». È l’unica notifica che mostra il nome di un PG sulla schermata di blocco.
- Destinatari: tutti gli utenti con le notifiche attive, compreso chi ha raggiunto il traguardo. Nessuna voce per disattivare solo questi avvisi. Valgono le impostazioni generali dell’app e del telefono.
- Una sola volta per PG e soglia, anche dopo una resurrezione. Le soglie già superate al rilascio non contano.
- Whisper, sessioni e bisogni del PG passano avanti nella coda.
- Il tocco apre la classifica per i membri e il GM della campagna. Per gli altri apre solo l’app.

## Approcci

- Aggiornamento: ricarica periodica (scelta) oppure Supabase Realtime. Realtime richiederebbe di rendere leggibile ai giocatori lo stato dei PG altrui.
- Rilevamento delle soglie: trigger sul punteggio (scelto) oppure scansione periodica. Il trigger vede ogni passaggio una sola volta.

## Rilascio

1. Web, 2. migrazione, 3. app. Il server precedente descriverebbe il nuovo avviso come una sessione aggiornata, quindi la migrazione va applicata dopo il deploy Web. Le app fino alla 1.0.5 ricevono l’avviso e al tocco si aprono senza navigare. Produzione e pubblicazioni richiedono una conferma separata.
