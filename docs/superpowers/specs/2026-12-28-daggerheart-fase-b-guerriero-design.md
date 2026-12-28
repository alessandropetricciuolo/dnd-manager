# Daggerheart · Passo B, primo traguardo: il Guerriero

ID: CAM-06, PG-01–03, PG-06, PG-07. Fonti: note Obsidian DH 01, 03–07, 12. Stato: approvato il 28 dicembre 2026.

## Obiettivo e perché
Due personaggi dimostrativi di classe Guerriero, uno di livello 1 e uno di livello 5, passano da scelte guidate a scheda digitale, PDF Barber & Dragons e assegnazione a un giocatore. Serve a trovare presto gli errori di dati e di regole, prima di estendere il lavoro alle nove classi.

Riuscito se:
- il GM crea i due personaggi senza calcolare nulla a mano;
- i valori di anteprima, scheda e PDF coincidono con un esempio verificato a mano sul manuale;
- cambiando una scelta precedente, i dati derivati si aggiornano e le scelte diventate invalide vengono segnalate;
- le campagne D&D si comportano come prima.

## Contenuti e permessi
Alessandro ha dichiarato il 28 dicembre 2026 di avere i permessi per usare i contenuti di Daggerheart. L'approvazione di questo documento autorizza a leggere il Markdown e il PDF locali del manuale (anche con agenti) per preparare i dati, e a caricarli nel database. Il deposito GitHub è pubblico: **nessun testo del manuale entra in Git**, nemmeno nei test, nelle migrazioni o nei documenti. Grafica e impaginazione sono originali: niente scansioni, illustrazioni o loghi del manuale.

## Strade considerate per il catalogo
| Strada | Pro | Contro |
|---|---|---|
| **Database del sito (scelta da Alessandro)** | Testi fuori da GitHub, correzioni senza ripubblicare | Tabelle, permessi e importazione da costruire |
| File nel codice | Semplice e testabile | I testi diventano pubblici |
| Lettura del Markdown a ogni uso | Nessuna trascrizione | Fragile, il piano segnala formule corrotte |

## Perimetro dei contenuti
- Classe Guerriero con entrambe le sottoclassi, nei tre gradi (base, specializzazione, maestria).
- Tutte le origini e tutte le comunità del manuale base.
- Carte dei domini Lame e Ossa dal livello 1 al 5.
- Armi e armature dei ranghi usati dai livelli 1–5 e dotazione iniziale di classe.

## Scelte di progetto
**Catalogo.** Voci versionate nel database, con tipo, riferimento di pagina e versione. Accesso diretto negato ad `anon` e `authenticated`: lo legge solo il server, che consegna al browser le voci necessarie a chi ha diritto di vederle. Un comando di importazione legge file da una cartella locale esclusa da Git, li valida e li carica; rieseguirlo non crea doppioni. Ogni valore va controllato sul PDF, non solo sul Markdown.

**Regole di calcolo.** Nel codice, con test su valori inventati o puramente numerici. Un solo calcolo sul server alimenta anteprima, scheda e PDF.

**Personaggio.** Si riusa `campaign_characters` (nome, ritratto, assegnazione, accessi). La configurazione DH sta in `rules_snapshot`, riconoscibile dal sistema, con versione dello schema, versione del catalogo e scelte per livello. Valori derivati e correzioni restano distinti.

**Database.** Il blocco del passo A si restringe: su una campagna Daggerheart si salvano solo personaggi in formato DH; su una campagna D&D quel formato è rifiutato. Un client vecchio non deve poter sovrascrivere un personaggio DH con dati D&D.

**Creazione guidata.** Solo GM/Admin, solo One Shot. Livello finale 1–5, sottoclasse, origine, comunità, identità e pronomi, tratti (−1, 0, 0, +1, +1, +2), armi e armatura, due Esperienze, due carte dominio; poi, in ordine, le scelte di ogni livello: tappe ai livelli 2 e 5, due avanzamenti, nuova carta, eventuale scambio, dotazione massima di cinque carte e riserva. Riepilogo modificabile, conferma, salvataggio, assegnazione. Una bozza incompleta si può riprendere.

**Scheda Web.** Consultazione da telefono secondo DH 06 per il GM e per il giocatore assegnato. Il giocatore vede solo il proprio personaggio.

**PDF.** Renderer dedicato con `pdf-lib`, A4 leggibile in bianco e nero, due fogli (tavolo e preparazione) come in DH 05, caselle vuote per la matita. Privilegi di classe e sottoclasse stampati; delle carte dominio si stampano nome, livello e costo di richiamo, perché al tavolo ci sono le carte fisiche e il testo è nella scheda Web.

**Carte fisiche.** Elenco delle carte di ogni personaggio per il GM, con avviso quando due personaggi della campagna richiedono la stessa carta.

## Scelte mie, da correggere se non ti tornano
- Niente multiclasse al livello 5: richiede il catalogo di una seconda classe. Si segnala come non ancora disponibile.
- Le risorse (PF, Stress, Speranza, Armatura) sulla scheda Web non si marcano ancora: arrivano con la Regia (passo D). A tavolo si usa la stampa.
- Le origini e le comunità si caricano tutte, perché limitarle renderebbe la prova poco realistica.
- Le app installate non si modificano; vanno provate prima di pubblicare.

## Non obiettivi
Altre otto classi, livelli 6–10, compilazione manuale Long, Quest, Regia e GM Screen DH, connettore ChatGPT, app, pubblicazione. Nessuna migrazione o scrittura in produzione.

## Verifica
Test delle regole ai livelli 1, 2 e 5; test di migrazione e permessi con PGlite; prova nel browser sul progetto Supabase `barber-dragons-test` con account inventati; confronto a vista dei PDF dei due personaggi; test D&D esistenti, tipi, lint e build.

## Lasciato a chi realizza
Forma delle tabelle del catalogo, formato dei file di importazione, divisione dei componenti.
