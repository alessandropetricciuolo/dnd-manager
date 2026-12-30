# Ripristino di Wiki e schede PG (`ADM-12`)

Progetto del 30 dicembre 2026. Da approvare prima del piano di implementazione.

## Scopo

Alessandro vuole annullare un errore su Wiki o schede PG riportando il contenuto allo stato precedente, partendo dal Registro operazioni (`ADM-11`).

Oggi il registro conserva chi, cosa e quando. Non conserva testi né schede, e le modifiche al contenuto della scheda (`rules_snapshot`) non compaiono affatto. Il progetto Supabase è sul piano Free, senza backup ripristinabili.

## Obiettivi

- Ripristinare modifiche ed eliminazioni di voci Wiki e schede PG fatte da Web, App, Command Center o MCP.
- Conservare le versioni per 90 giorni (deciso da Alessandro).
- Ripristino riservato all'Admin, registrato e a sua volta annullabile.

## Fuori perimetro

- Recupero di errori precedenti all'attivazione.
- Sessioni, campagne, mappe, missioni, note GM, ruoli, PE.
- Ripristino di un'intera campagna eliminata.
- Stato di gioco (vedi sotto).
- Copia delle immagini. Backup contro la perdita del progetto Supabase.
- Interfaccia nell'app mobile.

## Sarebbe un fallimento se

- un ripristino sovrascrivesse in silenzio una modifica più recente;
- rendesse visibile ai giocatori un contenuto segreto senza avviso;
- riportasse indietro PF, slot spesi, monete o PE durante il gioco;
- un errore nella cattura passasse inosservato.

## Strade considerate

| Strada | Pro | Contro |
|---|---|---|
| **Archivio versioni separato (scelta)** | Registro leggero, scadenza indipendente, cattura da qualunque client | Nuova tabella e spazio da controllare |
| Allargare `admin_operation_events` | Meno oggetti | Mescola testi completi e registro, pulizia difficile |
| Backup dell'intero database | Protegge dai disastri | Annullare un errore riporta indietro tutto |

Per le eliminazioni si ricrea il contenuto dalle versioni, con gli stessi ID. L'alternativa, un cestino basato su `archived_at`, richiederebbe di filtrare le voci archiviate in tutte le letture: oggi solo alcune lo fanno.

## Cattura

Tabella nuova, per esempio `content_versions`: transazione, identificativo della richiesta, tabella, ID riga, operazione, riga precedente completa (`jsonb`), impronta dello stato successivo, autore, data, scadenza. Nessun accesso ad `anon` e `authenticated`. Il server legge e usa funzioni dedicate. Non ha chiavi esterne verso i contenuti, così sopravvive alle eliminazioni.

La cattura avviene nel database, con trigger nella stessa transazione della modifica. Se la versione non si salva, la modifica fallisce.

Righe da catturare:

- Wiki: `wiki_entities`, `wiki_relationships`, `entity_permissions`, `explorations`.
- Personaggi: `campaign_characters`.
- Tutto ciò che un'eliminazione cancella o scollega. Per la Wiki: `mission_encounter_monsters`, `gazette_event_entities`, `eldaria_mcp_grants`, `eldaria_mcp_summaries`, `map_pins`, `maps`, `regia_extras`. Per i PG: tabelle dei tornei, `session_hour_awards`, `session_xp_awards`, `tavern_score_events`, `session_live_characters`. L'elenco va riverificato sullo schema di produzione al momento della migrazione.

Per i PG si crea una versione solo se cambia un campo ripristinabile. Le variazioni di solo stato di gioco non ne creano.

**Raggruppamento.** Un salvataggio Wiki è fatto di più richieste al database e riscrive tutte le relazioni. Il server assegna un identificativo a ogni operazione (intestazione accanto a `x-bd-origin`) e l'archivio la mostra come una sola azione. In mancanza, vale la transazione.

**Salvataggi ravvicinati.** Stesso autore, stessa riga, entro 10 minuti: resta la prima versione precedente e si aggiorna l'impronta successiva. Le eliminazioni non si accorpano mai. Gli scollegamenti automatici non si accorpano mai.

**Registro.** Le modifiche alla sola scheda devono comparire in `ADM-11` come «Modifica» del personaggio.

## File

- **Immagini:** la versione conserva l'indirizzo. Quelle su Telegram restano. Quelle su Google Drive si recuperano solo se il file su Drive resta invariato. Prima dell'attivazione conviene completare la copia di riserva su Telegram già prevista (`INT-02`) e controllare quante ne restano scoperte.
- **PDF delle schede:** il sito smette di cancellare il vecchio file quando si sostituisce o si elimina un PG. Restano le cancellazioni dei caricamenti falliti. Una pulizia giornaliera elimina le versioni scadute e i PDF che non sono usati né da un PG né da una versione ancora valida.
- **Video Wiki:** il sito non cancella più il file quando il video viene tolto da una voce: i video rimossi restano fino alla pulizia del passo 3. Restano le cancellazioni dei caricamenti abbandonati.

## Ripristino

Dal dettaglio di un'operazione in Admin → Registro operazioni, pulsante «Ripristina»:

1. confronto tra stato attuale e stato che verrebbe ripristinato, limitato ai campi toccati da quell'operazione;
2. avviso esplicito se cambia la visibilità;
3. se un campo è stato modificato di nuovo dopo l'operazione, viene indicato come conflitto e resta invariato, salvo scelta esplicita di sovrascriverlo;
4. conferma, poi applicazione in un'unica transazione: tutto o niente.

Per un'eliminazione si ricreano la riga e quelle collegate. Un collegamento verso qualcosa che non esiste più viene saltato ed elencato nell'esito. Per una creazione non è previsto il pulsante: si usa l'eliminazione normale, che resta ripristinabile.

**Stato di gioco.** Restano i valori attuali di `hit_points`, di `temp_hp`, `death_saves`, `usedSpellSlots`, `inspiration`, `exhaustion`, `usedArcanum`, `hit_dice.current` e `features[].usesCurrent` dentro `rules_snapshot` (totale e tipo dei Dadi Vita, definizioni delle capacità e tratti caratteriali sono invece contenuto ripristinabile), di monete, PE, Taverna, posizione e calendario. Se un PG eliminato viene ricreato, si usano i valori salvati. L'assegnazione al giocatore passa da `assign_character_with_xp`.

Dopo il ripristino si aggiorna la memoria di campagna (AI) e si ricaricano le pagine interessate.

## Privacy

Le versioni contengono dati dei giocatori. La cancellazione di un account (`complete_barber_account_deletion`) rimuove anche versioni e PDF che lo riguardano, senza aspettare i 90 giorni.

## Consegna in tre passi

1. **Cattura.** Migrazione, identificativo operazione, PDF conservati, rimozione nella cancellazione account. Da rilasciare per prima: ogni modifica precedente non è recuperabile.
2. **Ripristino delle modifiche**, Wiki e schede.
3. **Ripristino delle eliminazioni** e pulizia giornaliera. La prima scadenza arriva 90 giorni dopo il passo 1.

## Verifiche

- Test su database isolato (PGlite, come `supabase/tests/admin_operations.test.ts`): cattura da ogni operazione, eliminazione con collegamenti e ricreazione, conflitto, stato di gioco conservato, accessi negati, transazione annullata.
- Prova sul progetto `barber-dragons-test`, poi con una voce e un PG di prova in produzione.
- Controllo dello spazio del database dopo due settimane. Oggi 234 MB su 500. Una versione Wiki pesa circa 2 KB, una scheda circa 35 KB.
- `ADM-11` in produzione non ha ancora registrato una modifica reale: verificarlo nel passo 1.

## Scelte lasciate all'implementazione

Nomi di tabelle e funzioni, forma del confronto a schermo, meccanismo della pulizia giornaliera (il progetto oggi non ha attività pianificate).

## Note per i passi 2 e 3

Emerse dalle revisioni del passo 1.

- Raggruppare le versioni per identificativo di richiesta **e** autore: un client autenticato può inviare l'identificativo di un altro.
- Le impronte in `changed` dei campi data dipendono dal fuso della sessione, e quelle della scheda si calcolano dopo `sheet_without_play_state`.
- `entity_permissions` non ha chiave esterna verso la Wiki: dopo un'eliminazione le righe restano.
- La cancellazione di un account elimina tutte le versioni dei PG che gli sono stati assegnati, anche per i periodi di altri giocatori.
- La pulizia del passo 3 deve eliminare anche PDF e video non più usati. Il passo 3 va rilasciato entro 30 giorni dal passo 1 se arriva una richiesta di cancellazione.
- Controllare lo spazio del database dopo la prima settimana.
