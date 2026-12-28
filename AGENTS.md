# Barber & Dragons — Istruzioni di progetto

## Continuità di prodotto e review

Prima di pianificare, implementare o revisionare una modifica, leggere `PRODUCT.md` dalla radice del repository. Verificare il comportamento attuale nel codice e nei test pertinenti. Collegare il lavoro a un obiettivo documentato, individuare i comportamenti da preservare e stabilire come verificare il risultato. In review, confrontare il diff con la richiesta e con la direzione concordata e segnalare regressioni e lacune di verifica. Per un fix piccolo bastano controlli mirati.

Se la proposta cambia l'utente di riferimento, il flusso principale o la promessa della release, spiegare ad Alessandro la decisione e il suo impatto e attendere la sua conferma prima di implementare o delegare. Dopo la conferma, aggiornare `PRODUCT.md` con la direzione concordata. Se il contesto è incompleto o contraddittorio, cercare le decisioni nel repository e chiedere solo il chiarimento che cambia il lavoro. Codice e test descrivono il comportamento esistente e le verifiche disponibili. Un cambiamento di direzione richiede una decisione esplicita.

Per i lavori sul generatore V2, seguire anche `docs/ANTIGRAVITY_GENERATORE_V2_HANDOFF.md` e `docs/GENERATORE_V2_LAB.md`. Applicare la stessa regola alla consegna ad Antigravity.

## Registro delle funzionalità

Queste istruzioni valgono per Codex e Antigravity, anche quando il lavoro parte da una sottocartella o da un worktree. Il registro condiviso è [docs/FUNZIONALITA.md](docs/FUNZIONALITA.md).

1. **Prima di pianificare o implementare**, apri il registro e cerca per nome, sinonimi, ruolo e percorso utente. Verifica nel codice le voci possibili. Riusa l'ID del comportamento esistente, anche quando la richiesta usa un altro nome o chiede di portarlo su un'altra piattaforma. Se il comportamento è nuovo, aggiungi una voce quando lo implementi o quando Alessandro approva una decisione da registrare come pianificata.
2. **Prima di ogni commit**, anche quando la richiesta è soltanto di committare lavoro altrui, apri il registro e controlla il diff in stage. Se cambiano comportamento, accessi, percorso utente, perimetro di piattaforma o stato di rilascio, aggiorna le voci interessate e includi il registro nello stesso commit. Ricontrolla lo stage dopo l'aggiornamento. Se il diff contiene soltanto cambi interni, registra l'esito della consultazione nel messaggio del commit o nella consegna. Per un commit funzionale indica gli ID nel messaggio.
3. **Prima di candidare o registrare un rilascio**, confronta le funzionalità della build effettiva con gli ID approvati e quelli da trattenere. Aggiorna la sezione Rilasci con piattaforma, canale, versione, build o deploy, commit ed evidenza disponibile. Registra le decisioni di Alessandro e l'esito di collaudo o pubblicazione quando verificati nel rispettivo ambiente.
4. **In consegna**, riporta gli ID consultati o aggiornati e i riscontri rilevanti. Quando passi il lavoro a un altro agente, includi il link al registro e gli ID già individuati.
