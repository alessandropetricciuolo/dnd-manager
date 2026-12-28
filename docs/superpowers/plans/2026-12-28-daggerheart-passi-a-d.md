# Daggerheart · completamento dei passi A–D

> Un subagente economico per pacchetto; la sessione principale rivede e verifica. Richiesta di Alessandro del 28 dicembre 2026: completare A, B, C, D prima del collaudo al tavolo.

**Specifica:** note Obsidian `DH 02`–`DH 09` e `DH 12` in `/Volumes/T7/Alex/10 Progetti/Barber & Dragons - Daggerheart/`. **Stile:** `docs/STILE_DAGGERHEART.md` (obbligatorio per schermate e PDF).

## Vincoli
- Worktree `.worktrees/riallineamento`, ramo `daggerheart-fase-b`. Commit per percorso, solo locali.
- Deposito pubblico: testi del manuale solo in `daggerheart-data/` (ignorata da Git).
- Nessun push, deploy o accesso alla produzione. Migrazioni remote solo sul progetto di prova, dalla sessione principale.
- Un server di prova può essere acceso sulla porta 3210: non eseguire `npm run build` né cancellare `.next`.
- D&D invariato. Seguire `AGENTS.md` (registro `docs/FUNZIONALITA.md`).

## Pacchetti, in ordine
1. **Motore (sonnet).** Livelli 1–10 e rango 4; multiclasse (dal 5°, un dominio nuovo, carte fino a metà livello per eccesso, esclusione con la progressione di sottoclasse, una sola volta); tratto da Incantatore; tipi di catalogo per compagno e forme bestiali; schermate di avanzamento, scheda e PDF aggiornati. Le scelte già salvate restano leggibili.
2. **Dati (sonnet, in parallelo, solo `daggerheart-data/`).** Le altre 8 classi e sottoclassi; i 9 domini ai livelli 1–10; armi e armature di rango 4; compagno del Ranger; forme bestiali del Druido. Ogni numero controllato sulle pagine del PDF.
3. **Protezioni e chiusura, passo A (sonnet).** Il database rifiuta PE, monete e comandi live D&D sui PG Daggerheart; note e file del GM tornano nell'area GM; chiusura senza campi PE; l'app (sorgente) non mostra la scheda D&D per un PG Daggerheart.
4. **Formati, passo C (sonnet).** Daggerheart anche per Quest (guidata) e Long (compilazione manuale dei valori finali, con avvisi e confronto prima/dopo). Accessi invariati per formato. Paura conservata tra le sessioni di una Long.
5. **Stampa e carte, passo B (sonnet).** Ritratto nel PDF, stampa di gruppo, distinta carte stampabile, copie possedute per carta con mancanze e alternative valide, assenti esclusi.
6. **Regia, passo D (sonnet).** Archivio di avversari e ambienti inseriti dal GM e copiati nella scena; stima Punti Battaglia; innesco e regola di avanzamento dei conti.
7. **Verifica (sessione principale).** Suite, tipi, lint; migrazioni sul progetto di prova; prove nel browser; registro.

## Scelte prese senza chiedere
- Copie possedute: le inserisce il GM, valore iniziale 1.
- Avversari e ambienti li scrive il GM; il bestiario del manuale non si trascrive.
- Il collaudo al tavolo e le app pubblicate restano fuori (passo F).

## Da controllare a fine lavoro
Matrice 9 classi × 10 livelli con almeno un percorso valido ciascuna (DH 12), passaggi 1→2, 4→5, 7→8, multiclasse, compagno, forme; errori per livello 0, 11 e carta fuori livello.
