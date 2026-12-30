# Creazione PG nel registro Web GM

Audit del 30 dicembre 2026 su `bda450a9`. Direzione confermata e implementata localmente il 30 dicembre 2026. Le evidenze seguenti descrivono lo stato precedente alla modifica. Riferimenti in [PRODUCT](../PRODUCT.md) e nel [registro](FUNZIONALITA.md) alle voci PG-01, PG-03, PG-06 e PG-07. Preservare PG-02, PG-04, PG-05 e ADM-12.

## Evidenze e rischi

1. **Comandi incompatibili con la campagna.** La [pagina campagna](../src/app/campaigns/[id]/page.tsx#L505) passa al comando principale solo ID e apertura automatica. Nasconde le azioni del [registro](../src/components/characters/characters-section.tsx#L117), dove il tipo verrebbe passato. Il [dialogo](../src/components/characters/create-character-dialog.tsx#L71) assume quindi che la campagna non sia Long. Si possono offrire entrambi i generatori anche in Long. Il [server](../src/app/campaigns/character-actions.ts#L382) accetta schede generate e relativi PDF in creazione solo per Quest e One Shot. Passare il formato effettivo e mantenere il controllo server.
2. **Il giro tra pagine perde informazioni.** La [bozza](../src/components/characters/create-character-dialog.tsx#L147) conserva solo stringhe. L’avatar locale obbligatorio nella UI va riselezionato. La [navigazione](../src/components/characters/create-character-dialog.tsx#L284) porta anche la storia nell’URL. Il [rientro](../src/components/sheet-generator/generator-client.tsx#L253) usa una chiave per campagna, condivisa da due creazioni in schede browser diverse.
3. **La stampa può restare indietro.** Il [salvataggio](../src/components/characters/create-character-dialog.tsx#L200) può ricostruire il classico, riusa il V2 e omette anche la scheda strutturata generata se si sceglie un PDF esterno. Il server confronta nome e classe, ma non intercetta ad esempio un livello cambiato dopo la generazione. Separare i dati dall’allegato.
4. **Il manuale arriva dopo la creazione.** La [scheda Long](https://github.com/alessandropetricciuolo/dnd-manager/blob/bda450a9/src/components/characters/long-character-sheet-editor.tsx#L289) richiede un ID esistente. La [scrittura](../src/app/campaigns/character-actions.ts#L819) legge il PG prima di preparare la modifica. Estrarre campi e calcoli riutilizzabili e validare la nuova scheda Long già al primo inserimento. Evitare di creare un record temporaneo all’apertura.
5. **Incorporare il generatore così com’è duplicherebbe i campi.** Il [componente del Command Center](../src/components/sheet-generator/sheet-generator-embed.tsx) gestisce un altro form e la stampa classica. Riutilizzare le [azioni di anteprima e validazione](../src/lib/actions/generator-actions.ts#L93) e il pannello delle scelte. La [stampa V2](../src/app/api/sheet-pdf-v2/route.ts#L128) ricostruisce i valori dai manuali. Per una Long serve un ingresso di stampa che rispetti correzioni e dati parziali validati dal server, senza inventare valori mancanti.

## Interazione proposta

Usare la [struttura Wiki](../src/components/wiki/wiki-entity-dialog.tsx#L151). Una bozza per apertura, con identità e livello sempre leggibili. Ogni sezione chiusa riassume i valori o segnala cosa manca. Un errore apre la sezione e porta al campo. La barra inferiore resta visibile con **Genera PDF** e **Crea personaggio**. Dopo la generazione mostra anteprima, download e stato dell’allegato nello stesso editor.

- **Long**. Compilazione manuale iniziale, calcoli automatici e correzioni GM. Salvare anche una scheda incompleta. Stampare i valori inseriti lasciando vuoti quelli assenti.
- **One Shot e Quest**. Dopo i dati di base, **Completa automaticamente** applica le scelte valide proposte dal motore. Chiedere solo le scelte rimaste senza soluzione valida. Consentire la revisione prima della stampa. Conservare le scelte manuali compatibili e chiedere prima di sostituirle. Il formato di stampa classico resta accessibile nelle opzioni PDF.
- **Torneo**. Conservare i vincoli esistenti. Nessuna estensione implicita dei permessi.

Distinguere modifiche meccaniche e di stampa. Cambiare classe richiede di rivalutare capacità, magie ed equipaggiamento. Cambiare solo la storia inclusa nel PDF richiede solo una nuova stampa. Un PDF generato superato non va allegato silenziosamente. Un errore di stampa lascia intatta la bozza. Caricamento e link esterni restano disponibili.

## Ordine e verifica

1. Provare la stampa manuale con un PG Long con CA corretta, PF parziali e capacità personalizzata. Confrontare bozza, PDF e rilettura. È il punto di maggiore incertezza tecnica.
2. Costruire l’editor condiviso e il salvataggio Long in un solo invio. Integrare completamento e stampa One Shot e Quest nella stessa vista. Mantenere i generatori autonomi e le funzioni di importazione e download ZIP.
3. Riutilizzare i campi in modifica dopo aver verificato la conservazione di risorse vive, assegnazioni, versioni e schede recuperate. Nessuna migrazione automatica dei PG esistenti.

Baseline locale di 275 test superati con `tsx --test src/lib/__tests__/long-character-sheet-audit.test.ts src/lib/character-sheets/__tests__/*.test.ts src/lib/sheet-generator/__tests__/*.test.ts`. Esaminato il [test browser V2](../tests/e2e/gm/generator-v2.spec.ts#L124) sul salvataggio di un PG esistente. Nessuna prova browser eseguita per questo audit.

Per accettare il nuovo flusso, partire dal comando reale della campagna. Verificare Long parziale e One Shot incantatore, assenza di navigazione, avatar conservato, modifica dopo stampa, errore e riprova, allegato esterno, annullamento senza record, doppio clic senza duplicati e due bozze indipendenti. Confrontare registro, vista giocatore e PDF riaperto. Verificare anche i vincoli Quest e Torneo.

## Collaudo dopo l’implementazione

Il 30 dicembre 2026 sono passati il controllo TypeScript, 285 test locali e tre prove Playwright isolate in [generator-v2.spec.ts](../tests/e2e/gm/generator-v2.spec.ts). La Long conserva una capacità personalizzata e richiede di rigenerare il PDF dopo una correzione della CA. La One Shot conserva il file avatar durante la generazione V2 e salva gli incantesimi. La Quest scarica il PDF classico con un clic. La verifica del salvataggio usa un archivio simulato e un URL immagine di prova. Il caricamento reale su Telegram resta fuori dal collaudo.

La prova aggiuntiva sulle 13 classi ha coperto una sottoclasse per classe a livello 5 e verificato la risposta positiva della stampa V2. Le schede manuali e quelle personalizzate hanno una stampa dedicata che accetta i valori corretti dal GM. Le prove non certificano la correttezza di ogni combinazione di classe, livello e opzioni. Nessuna pubblicazione.
