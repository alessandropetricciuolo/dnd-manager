# Daggerheart · Passo A, isolamento

ID: CAM-06, con CAM-01, CAM-02, SES-01–05, PG-01–02, GM-01, INT-01. Fonte: note Obsidian DH 02, DH 03 e DH 13.

## Obiettivo
Creare una One Shot Daggerheart, prenotarla e impedire che su di essa agiscano percorsi D&D. Le campagne D&D restano invariate.

## Scelta
Si riusa `campaigns.game_system_id` con la tabella `game_systems`, già presenti in produzione (residuo mai versionato, tutte le campagne su `dnd5e`). Scartate una seconda colonna testuale (due fonti per lo stesso dato), i soli controlli nel sito (le app installate scrivono direttamente su Supabase) e tabelle separate per DH (duplicano prenotazioni).

- D&D 5e: `00000000-0000-4000-8000-000000000001` (valore predefinito).
- Daggerheart: `00000000-0000-4000-8000-000000000005`, slug `daggerheart`.

## Regole nel database
- Daggerheart ammette solo `type = 'oneshot'` e `is_long_campaign = false`.
- Il sistema di una campagna Daggerheart non si cambia, né in entrata né in uscita.
- Nessun personaggio può essere inserito o spostato in una campagna Daggerheart. Il passo B allenterà il blocco per il formato dati DH.

## Sito e connettore
- Creazione: scelta del sistema prima del formato, coppia validata sul server.
- Sistema visibile in elenco, bacheca e calendario prima della prenotazione.
- Pagina campagna DH: niente registro PG D&D né GM Screen D&D, con un avviso «in arrivo».
- Connettore: rifiuto delle operazioni con semantica D&D (mostri, PE) su campagne DH.

## Limiti di questo passo
Nessuna scheda DH, nessun catalogo o testo di regole, nessuna Regia DH, nessuna modifica alle app. Le app installate possono mostrare una scheda vuota per una campagna DH. Verifica in locale con PGlite e test: manca un ambiente Supabase di prova, quindi creazione e prenotazione nel browser restano da collaudare. La migrazione va applicata prima di pubblicare il codice.
