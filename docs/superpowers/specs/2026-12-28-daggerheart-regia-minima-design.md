# Daggerheart · Regia minima (passo D ridotto)

ID: CAM-06, con GM-01, GM-02, PG-02, PG-05, SES-05. Fonti: note Obsidian DH 06, 08, 09. Stato: approvato il 28 dicembre 2026.

## Obiettivo e perché
Giocare una One Shot Daggerheart vera con dadi, carte e schede stampate, mentre il GM tiene sul sito Paura, conti, avversari e risorse del gruppo. Serve a provare il lavoro al tavolo prima di estenderlo alle altre classi.

## Prova di riuscita
Quattro PG, Paura 4, un conto pubblico «recuperare la campana» a 4 e uno segreto «arrivo della pattuglia» a 3.
- Il GM registra un successo con Paura su entrambi: la campana va a 3, la pattuglia a 2, la Paura a 5.
- Lo schermo dei giocatori mostra Paura 5 e il solo conto pubblico, a 3; il titolo segreto non arriva nemmeno nei dati di rete.
- «Annulla» ripristina insieme conti e Paura.
- Dopo un ricaricamento della pagina tutto è come prima.
- La sessione si chiude senza PE.

## Strade considerate
| Strada | Pro | Contro |
|---|---|---|
| **Pagina dedicata (scelta da Alessandro)** | Semplice al tavolo, GM Screen D&D intatto | Immagini e audio vanno ricollegati |
| Dentro il GM Screen 2.0 | Disposizione nota | Intrecciato con iniziativa e PE, rischio per D&D |
| Solo nel browser, senza database | Rapida | Il giocatore non vede le risorse, si perde cambiando computer |

## Cosa fa
**Accesso.** Dalla campagna DH, solo GM/Admin, per una sessione programmata. Sostituisce l'avviso «GM Screen in arrivo».

**Apertura.** Il GM conferma i PG presenti. La Paura parte dal numero di presenti (massimo 12).

**Gruppo.** Per ogni presente: PF, Stress, Armatura segnati e Speranza disponibile (massimo 6, si parte da 2), note sulle condizioni, scheda apribile senza perdere la scena. Un aiuto facoltativo, dato il danno, propone quanti PF segnare in base alle soglie (1, 2 o 3) e l'uso di una casella Armatura; applica solo dopo conferma. All'ultimo Stress segnala «Vulnerabile», all'ultimo PF ricorda la mossa finale.

**Paura.** +1, −1, annulla.

**Conti.** Titolo, valore iniziale, tipo (progresso o conseguenza), pubblico o privato (privato alla creazione), effetto finale. +1, −1, annulla. Esito di un'azione, con anteprima e conferma:

| Esito | Progresso | Conseguenza | Paura |
|---|---:|---:|---:|
| Critico | −3 | 0 | 0 |
| Successo con Speranza | −2 | 0 | 0 |
| Successo con Paura | −1 | −1 | +1 |
| Fallimento con Speranza | 0 | −2 | 0 |
| Fallimento con Paura | 0 | −3 | +1 |

Il GM sceglie a quali conti applicarlo; nessuno si muove da solo. A zero decide il GM.

**Avversari.** Inseriti a mano: nome, difficoltà, soglie, PF, Stress, attacco e danno, note. Si duplicano e ogni copia ha ferite proprie.

**Immagini e audio.** Si riusano la Regia immagini e l'audio esistenti, dalla stessa pagina.

**Proiezione.** Paura (se il GM la mostra) e conti pubblici sopra l'immagine proiettata, aggiornati in pochi secondi; funziona anche senza immagine.

**Giocatore.** Sulla propria scheda vede le risorse correnti della partita, in sola lettura, aggiornate in pochi secondi.

**Chiusura.** Presenze e riassunto con il flusso esistente, senza PE.

## Scelte di progetto
- Lo stato della partita è **uno per sessione**, nel database, con numero di revisione: un salvataggio superato viene rifiutato e la pagina si ricarica. Una nuova sessione parte pulita.
- Accesso alla tabella solo dal server; il server filtra ciò che invia a proiezione e giocatore.
- Aggiornamento per interrogazione periodica, senza canale in tempo reale.
- Regole pure (esiti, danni, limiti, annulla) con test; interfaccia pensata per computer o tablet.

## Scelte mie, da correggere se non ti tornano
- La Paura appartiene alla sessione: la conservazione tra sessioni dello stesso gruppo serve alle Long e viene dopo.
- Niente QR né condivisione live esistente (PG-05): per questa versione basta che il giocatore apra la propria scheda.
- Niente tiri registrati: i dadi restano fisici.

## Non obiettivi
Catalogo di avversari e ambienti, Punti Battaglia, mappe tattiche, telecomando, app, connettore ChatGPT, pubblicazione. Nessuna migrazione in produzione.

## Verifica
Test delle regole; PGlite per permessi e revisione; prova di riuscita nel browser sul progetto di prova; test D&D esistenti, tipi, lint.

## Lasciato a chi realizza
Forma dello stato salvato, divisione dei componenti, frequenza di aggiornamento.
