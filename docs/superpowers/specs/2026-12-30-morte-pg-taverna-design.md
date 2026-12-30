# Morte e resurrezione del PG in Taverna

Stato: approvato e implementato il 30 dicembre 2026, non rilasciato. Campagne `long`, app mobile.

## Intento

Dare un peso alla cura del PG: l'abbandono prolungato lo fa morire e la nuova vita ricomincia da zero. È un gioco della Taverna e non tocca la scheda né le regole D&D 5e.

## Regole (approvate il 30 dicembre 2026)

1. **In fin di vita.** Quando tutte e quattro le barre sono a 0 parte un conto di 48 ore. Una cura qualsiasi lo interrompe.
2. **Morte.** Allo scadere, la Taverna mostra la lapide. Cure, minigiochi e guardaroba sono bloccati.
3. **Resurrezione.** Il giocatore la avvia quando vuole, con un rito breve.
4. **Si azzerano** punteggio, trofei (Dado d'Ottone e trofei di cura con i loro conteggi), Coppa di Rame e oggetti sbloccati con il punteggio.

### Scelte proposte da Claude, da confermare leggendo

- Il PG risorge con le barre a 50.
- Restano l'aspetto (colori, volto, capelli, opzioni libere del guardaroba); gli oggetti a traguardo vengono tolti di dosso.
- Restano come memoria il record della vita migliore e il numero di morti. Sono numeri, senza vantaggi.
- La classifica mostra il punteggio della vita in corso.
- Al lancio nessuno muore subito: per chi è già a zero, le 48 ore partono dall'accensione della funzione.
- La notifica «sta morendo» rientra nella categoria «Bisogni del PG» e apre la Taverna.

### Precisazione emersa in revisione

Quando il GM assegna (o riassegna) un PG a un giocatore, il conto riparte: nessuno riceve un PG già morto. Conseguenza: togliendo e riassegnando un PG morto, il GM gli ridà 48 ore.

## Fuori perimetro

Effetti sulla scheda D&D, costi o punizioni per risorgere, morte di PG senza giocatore, intervento del GM sulla morte.

## Approcci

| | Come | Pro e contro |
|---|---|---|
| **A, scelto** | Il server ricava il momento della morte dall'ultima cura e dal calo delle barre | Esatto anche ad app chiusa, nessun dato che resta indietro. La stessa formula vive in app, server e database |
| B | Un lavoro periodico scrive «morto» nel database | Semplice da leggere, ma se il lavoro salta o tarda gli stati sono sbagliati |
| C | Decide l'app | Poco lavoro, ma è aggirabile e non avvisa ad app chiusa |

## Cosa serve

- **Calcolo:** `zero = ultimo aggiornamento + max(barra / calo orario)`; `morte = max(zero, data di accensione) + 48 ore`.
- **Server:** rifiuta le cure dopo la morte; la resurrezione è un'unica operazione atomica che azzera stato e `tavern_score`. La tabella `tavern_score_events` resta come storico.
- **Uso senza rete:** una cura fatta prima della morte e inviata dopo vale in base all'ora in cui è avvenuta (entro le 72 ore già previste). Le azioni della vita precedente vengono scartate dopo la resurrezione.
- **App:** stato in fin di vita con conto alla rovescia, lapide, rito, record e numero di morti.
- **Notifica:** un avviso per ogni ingresso in fin di vita, generato dal controllo ogni 5 minuti già esistente.

## Rilascio

Le versioni attuali dell'app non conoscono la morte: un PG morto risulterebbe bloccato senza poter risorgere. La funzione si accende solo dopo che i giocatori hanno installato la nuova versione. La stessa versione porta i «Bisogni del PG» attivi di base.

## Verifica

Test sul calcolo dei tempi, sul salvataggio prima e dopo la morte, sulle azioni senza rete, sull'azzeramento completo e sulla notifica; migrazione provata sul database di test prima della produzione.
