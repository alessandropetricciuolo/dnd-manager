# Funzionalità di Barber & Dragons

Inventario dei comportamenti individuabili nel repository. Cerca il nome, i sinonimi o il percorso che ricordi. Ogni ID è stabile e si usa anche nei commit e nelle candidature di rilascio. [Direzione di prodotto](../PRODUCT.md) · [Procedura release mobile](mobile-release.md)

[Rilasci](#rilasci) · [Accesso e community](#accesso-e-community) · [Campagne e sessioni](#campagne-e-sessioni) · [Personaggi e regole](#personaggi-e-regole) · [Taverna](#taverna) · [Wiki e missioni](#wiki-e-missioni) · [Regia e proiezioni](#regia-e-proiezioni) · [Tornei](#tornei) · [Assistente e integrazioni](#assistente-e-integrazioni) · [Amministrazione](#amministrazione)

## Come leggere e aggiornare il registro

- **Implementata** significa che il percorso ha un riscontro nel codice. **Locale** segnala una differenza verificata nella copia di lavoro. **Legacy** indica un percorso precedente ancora presente. **Lab** indica un percorso sperimentale o di prova. **Pianificata** si usa per le decisioni già registrate che aspettano implementazione. Lo stato predefinito delle righe è **Implementata**. Le colonne Web e App indicano le superfici di codice. App comprende iOS e Android salvo limitazioni esplicite.
- Registra un collaudo con esito, ambiente o dispositivo, data e riferimento alla prova. I punti di verifica qui sotto indicano come provarlo. La disponibilità per gli utenti si registra nella sezione [Rilasci](#rilasci) con una prova per canale.
- Riusa l'ID se il comportamento esiste già, anche se cambia il nome o arriva su una nuova piattaforma. Se il comportamento è nuovo, assegna il prossimo ID libero dell'area. Aggiorna percorso, perimetro e prova quando cambiano. Per un ritiro, mantieni l'ID e indica l'eventuale sostituto.
- Inventario iniziale del 5 dicembre 2026, basato sul checkout `32d88621` e sul confronto con le modifiche locali. Copre i flussi raggiungibili dal prodotto e le integrazioni operative individuate. Le azioni e i componenti interni sono raggruppati sotto il comportamento che rendono possibile.

## Rilasci

### Canali disponibili e prove

| Canale | Evidenza | Funzionalità attribuite |
| --- | --- | --- |
| Web produzione | [Deploy Vercel](https://vercel.com/alessandropetricciuolos-projects/barberanddragons.com/2RUwCAVmtSFco4sHJm5P1S93NtE1) da `9c624fac`, verificato il 5 dicembre 2026. Migrazioni Supabase `20261205150024` e `20261205150034` applicate. L’API classifica risponde con 401 senza login e il dispatcher schedulato con 200. | Backend per `TAV-01` e `TAV-02`. |
| iOS App Store Italia | Versione **1.0.1**, pubblicata il **4 dicembre 2026**, verificata il 5 dicembre. [Scheda App Store](https://apps.apple.com/it/app/barber-dragons/id6839249536) · [Riscontro Apple](https://itunes.apple.com/lookup?id=6839249536&country=it) | Le build Expo iOS 9 e 10 hanno entrambe versione 1.0.1. Il numero effettivamente pubblicato e il suo commit vanno confermati in App Store Connect. |
| iOS TestFlight | **1.0.2 (11)** da `9c624fac`, [build EAS](https://expo.dev/accounts/alexiit33/projects/barber-and-dragons-mobile/builds/e647c450-0f01-4e71-b913-2a80c507a1fb). Apple ha completato l’elaborazione. [App Store Connect](https://appstoreconnect.apple.com/apps/6839249536/testflight/ios/36f8413d-b359-4cbd-9bd0-9471eb645488) conferma l’assegnazione a «Collaudo interno», con un tester. | `TAV-01`–`TAV-06`. Collaudo su iPhone da eseguire. |
| Android APK | L'artefatto collegato dalla [pagina di download](../src/app/app-mobile/page.tsx) coincide con la [preview EAS](https://expo.dev/accounts/alexiit33/projects/barber-and-dragons-mobile/builds/a354572b-4a97-4d37-9a0d-49d8e8d5978f) **1.0.0 (11)** da `4e24bfcc`. | Taverna base `TAV-03`–`TAV-06`, parità Long di scheda e Bacheca e client della Sessione live `PG-05` sono presenti in quel sorgente. Verificare anche la disponibilità delle dipendenze backend. |
| Android Google Play Italia · produzione e test | La [scheda pubblica italiana](https://play.google.com/store/apps/details?id=com.barberanddragons.mobile&hl=it&gl=IT) ha restituito HTTP 404 il 5 dicembre. | Lo stato dei track e la build distribuita vanno verificati in Play Console. |

### Build Expo di riferimento

Nella consultazione EAS del 5 dicembre queste build risultavano completate. Gli ID indicano i cambi di prodotto riscontrati nei sorgenti associati. Gli esiti sugli store e il collaudo si registrano per canale.

| Piattaforma e versione | Build e commit | Perimetro riscontrato |
| --- | --- | --- |
| iOS 1.0.1 (10) · produzione | [EAS](https://expo.dev/accounts/alexiit33/projects/barber-and-dragons-mobile/builds/90e5732e-cd71-4746-b71a-8f641bfd2e25) · `8b279b23` | Rispetto a iOS 9 aggiunge la gestione campagne GM `CAM-02`–`CAM-04`, sessioni e iscritti `SES-03`, scheda e assegnazione PG `PG-01`, sblocco contenuti `LOR-03`. |
| iOS 1.0.1 (9) e Android 1.0.1 (13) · produzione | [EAS iOS](https://expo.dev/accounts/alexiit33/projects/barber-and-dragons-mobile/builds/65569601-5551-4899-aa8f-f6ca312c0cce) · [EAS Android](https://expo.dev/accounts/alexiit33/projects/barber-and-dragons-mobile/builds/5f419023-aca7-4cba-b579-41af45284a7b) · `fdfc4012` | Rispetto all'APK 1.0.0 (11) aggiornano Regia, tracker e audio `GM-01`–`GM-04` e Wiki GM `LOR-01`, con il profilo nell'header `ACC-03`. |
| Android 1.0.0 (12) · produzione | [EAS](https://expo.dev/accounts/alexiit33/projects/barber-and-dragons-mobile/builds/54fa2799-94d0-4ddd-989b-392e748e2fd1) | Commit assente nei metadati Expo consultati. |

L'ultima richiesta successiva vista in Expo è Android **1.0.2 (14)**, preview annullata. [EAS](https://expo.dev/accounts/alexiit33/projects/barber-and-dragons-mobile/builds/b58af95c-fcc1-4d22-bedf-bc1fd8419acd)

La [configurazione sorgente](../mobile/app.json) di questo censimento riporta versione **1.0.0**, build iOS **8** e codice Android **12**. Per associare una funzione a una versione in uso occorrono il canale osservato e il commit della build o del deploy.

### Prossima decisione mobile

| ID | Stato del lavoro | Decisione di Alessandro | Verifica per candidarla |
| --- | --- | --- | --- |
| `TAV-01` Classifica della Taverna | TestFlight iOS 1.0.2 (11), Collaudo interno | Approvata per TestFlight | 161 test locali, migrazioni su database di prova e bundle iOS completati. Provare accumulo senza doppioni, classifica e ricompense su iPhone. |
| `TAV-02` Notifiche dei bisogni del PG | TestFlight iOS 1.0.2 (11), Collaudo interno | Approvata per TestFlight | Provare soglie, preferenza, ricezione e apertura della Taverna su iPhone. |
| `TAV-03`–`TAV-06` Cura, minigiochi e aspetto | TestFlight iOS 1.0.2 (11), Collaudo interno | Approvati per TestFlight con la progressione della Taverna | Verificare salvataggio, riprova dopo rete assente e persistenza degli oggetti equipaggiati. |
| `ACC-04`, `ACC-05` Pagine assistenza e privacy aggiornate | Aggiornamenti nei sorgenti Web dopo la base della build iOS 10. Account app collega alle pagine Web. | Da verificare sul deploy Web | Aprire i link dalla build distribuita e verificare contenuti e invio richieste sul sito effettivo. |
| `SES-03`, `SES-05` Iscritti GM e ripartizione XP | Correzioni dopo la base iOS 10, ai commit `96675357` e `455357a3`. | Da decidere | Verificare il roster nell'app con il backend corrispondente e la ripartizione XP nel GM Screen Web con tre fasce di livello. |

Per ogni candidatura registra piattaforma, canale, versione, numero e ID build, commit, esito QA, ID inclusi e ID da trattenere. Confronta gli ID con il contenuto effettivo della build, comprese API, migrazioni, configurazione e flag necessari. Segna il passaggio a test, review o pubblicazione quando il canale lo conferma. La decisione di includere o trattenere una funzione spetta ad Alessandro.

## Accesso e community

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `ACC-01` Accesso, registrazione email, recupero password | Web e App. Accesso con account Barber & Dragons. Registrazione e reset password passano dal sito. | [Login web](../src/app/login) · [Login app](../mobile/src/screens/auth/LoginScreen.tsx) · [QA auth](../tests/e2e/shared/auth.spec.ts) |
| `ACC-02` Google e Apple, login social, collega account | Web e App, con Apple nativo su iOS. Associa identità ai profili ammessi dal flusso di autenticazione. | [Login](../src/app/login) · [Apple mobile](../src/app/api/mobile/apple-sign-in/route.ts) · [Verifiche Google e Apple](mobile-release.md#accesso-con-google-su-sito-e-app) |
| `ACC-03` Profilo, avatar, password e preferenze | Web e App. Gestione delle impostazioni account. Nell'app il profilo apre anche il cambio modalità Giocatore/Regia GM per gli utenti abilitati. | [Profilo web](../src/app/profile/page.tsx) · [Account app](../mobile/src/screens/account/AccountScreen.tsx) · [QA profilo](../tests/e2e/player/profile.spec.ts) |
| `ACC-04` Centro assistenza, FAQ, ticket | Web, raggiungibile anche da Account nell'app. L'utente consulta le risposte e può inviare una richiesta di assistenza. | [Assistenza web](../src/app/support) · [Account app](../mobile/src/screens/account/AccountScreen.tsx) · Aprire FAQ e inviare una richiesta di prova. |
| `ACC-05` Privacy e cancellazione account | Web e App. Informativa e richiesta di cancellazione. Il completamento amministrativo è in `ADM-02`. | [Privacy](../src/app/privacy/page.tsx) · [Richiesta web](../src/app/delete-account/page.tsx) · [Richiesta app](../src/app/api/mobile/account-deletion/route.ts) |
| `COM-01` Sito pubblico, Scopri, Contatti | Web pubblico. Presenta la community, gli eventi e i recapiti. | [Home](../src/app/page.tsx) · [Scopri](../src/app/scopri/page.tsx) · [Contatti](../src/app/contatti/page.tsx) · [QA](../tests/e2e/public/marketing.spec.ts) |
| `COM-02` Master, gruppi e profili pubblici | Web pubblico. Elenco dei Master, profilo individuale Master e profilo pubblico Giocatore. | [Master](../src/app/masters/page.tsx) · [Profilo Master](../src/app/master/[username]/page.tsx) · [Profilo Giocatore](../src/app/player/[nickname]/page.tsx) |
| `COM-03` Hall of Fame, trofei e traguardi community | Web. Esposizione dei traguardi e trofei dei giocatori con gestione amministrativa di avatar e achievement. | [Hall of Fame](../src/app/hall-of-fame/page.tsx) · [Bacheca profilo](../src/components/profile/player-trophy-board.tsx) · [Gestione premi](../src/app/admin/gamification/page.tsx) |
| `COM-04` Download app, landing del lancio | Web → `/app-mobile`. Collega alla scheda iOS e all'APK Android con istruzioni d'installazione e link di supporto. | [Landing](../src/app/app-mobile/page.tsx) · Aprire entrambi i collegamenti per identificare gli artefatti. |

## Campagne e sessioni

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `CAM-01` Dashboard, Le Mie Saghe, Bacheca di Gilda | Web e App. Accesso ai propri tavoli e alle campagne disponibili. | [Dashboard](../src/app/dashboard/page.tsx) · [Schede web](../src/components/dashboard/dashboard-war-room-tabs.tsx) · [Home app](../mobile/src/screens/home/GuildHomeScreen.tsx) |
| `CAM-02` Creazione, impostazioni, visibilità e rimozione campagne | Web GM/Admin. Gestione di Long, Quest, Oneshot e Torneo. L'app GM modifica impostazioni di campagne esistenti secondo i permessi. | [Creazione](../src/components/create-campaign-dialog.tsx) · [Area campagna](../src/components/campaigns/campaign-workspace.tsx) · [Campagna GM app](../mobile/src/screens/gm/GmCampaignManageScreen.tsx) |
| `CAM-03` Adesione Long, Eldaria, ammissione manuale | Web e App. Gestione delle adesioni con percorso Eldaria a ingresso mediato dal GM e assegnazione del personaggio. | [Adesione](../src/components/campaigns/join-long-campaign-button.tsx) · [Gestione app](../mobile/src/screens/gm/GmCampaignManageScreen.tsx) · [QA accessi](../tests/e2e/player/campaign-access.spec.ts) |
| `CAM-04` Membri, gruppi e party | Web e App GM. Gestione iscritti, composizione dei party e assegnazione dei membri. I giocatori Long consultano i compagni. | [Membri web](../src/components/campaigns/campaign-party-members-panel.tsx) · [Gestione app](../mobile/src/screens/gm/GmCampaignManageScreen.tsx) · [Bacheca app](../mobile/src/screens/player/CampaignLoreScreen.tsx) |
| `CAM-05` Guida del Giocatore, Inizia qui, onboarding Eldaria | Web e App. Lettura della guida, promemoria e conferma per account. Il GM gestisce il contenuto. | [Guida web](../src/app/campaigns/[id]/primer/page.tsx) · [Guida app](../mobile/src/components/player/CampaignGuideModal.tsx) · [Test Eldaria](../src/lib/__tests__/eldaria-welcome.test.ts) |
| `SES-01` Calendario Tavoli, agenda, eventi aperti | Web e App. Ricerca e consultazione delle sessioni. Web GM/Admin dispone anche delle azioni sugli eventi di calendario. | [Calendario web](../src/components/dashboard/session-calendar.tsx) · [Calendario app](../mobile/src/screens/player/SessionsCalendarScreen.tsx) · [Eventi aperti](../src/components/dashboard/open-calendar-sessions-gm-panel.tsx) |
| `SES-02` Prenotazione, disdetta, capienza e lista d'attesa | Web e App Giocatore. Iscrizione alla sessione e consultazione dello stato confermato. | [Sessioni disponibili](../src/components/available-sessions-list-client.tsx) · [Iscrizione app](../mobile/src/hooks/usePlayerSessions.ts) · [QA prenotazione](../tests/e2e/flows/session-signup.spec.ts) |
| `SES-03` Gestione sessioni, iscritti e convocazioni | Web e App GM. Crea e modifica tavoli, consulta iscritti e convoca i giocatori eleggibili. | [Creazione web](../src/components/create-session-dialog.tsx) · [GM app](../mobile/src/components/gm/GmSessionsManagerModal.tsx) · [Test visibilità iscritti](../supabase/tests/session_signup_reads.test.ts) |
| `SES-04` Storico, riassunti e feedback post-sessione | Web e App. Lo storico mostra le sessioni concluse accessibili. Il giocatore invia un feedback e l'admin consulta le statistiche. | [Storico giocatore](../src/components/sessions/completed-sessions-list-for-player.tsx) · [Feedback app](../mobile/src/components/player/SessionFeedbackModal.tsx) · [Statistiche](../src/app/admin/feedback-statistics/page.tsx) |
| `SES-05` Chiusura, presenze e assegnazione PE/XP | Web GM e bozza mobile. Rileva presenti, riassunto e XP, con conferma finale nel flusso web. Include distribuzione dei PE di combattimento per livelli in GM Screen 2.0 e correzione manuale. | [Chiusura](../src/components/sessions/end-session-wizard.tsx) · [Presenze app](../mobile/src/screens/gm/GmXpAttendanceScreen.tsx) · [Test PE](../src/lib/gm/__tests__/session-xp.test.ts) |
| `SES-06` Whisper, Sussurri, messaggi segreti e broadcast | Web e App. Canale privato tra Giocatore e GM e invio a più destinatari dal GM dove previsto. | [Giocatore web](../src/components/player/player-secret-chat.tsx) · [Giocatore app](../mobile/src/screens/player/PlayerWhisperScreen.tsx) · [GM app](../mobile/src/screens/gm/GmWhispersInboxScreen.tsx) |
| `SES-07` Notifiche push Sessioni e Whisper | App. Preferenze per categoria, registrazione del dispositivo, dispatch e apertura della destinazione. Gli avvisi bisogni del PG sono in `TAV-02`. | [Account](../mobile/src/screens/account/AccountScreen.tsx) · [Instradamento](../mobile/src/notifications/PushNotificationRouter.tsx) · [Verifica su dispositivo](mobile-release.md#matrice-minima-per-la-beta) |

## Personaggi e regole

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `PG-01` Registro personaggi, assegnazione PG, import e PDF | Web GM. Creazione, import da catalogo, modifica, assegnazione e download singoli o ZIP. App GM offre assegnazione e lettura. | [Registro](../src/components/characters/characters-section.tsx) · [ZIP](../src/components/characters/download-campaign-sheets-button.tsx) · [Gestione app](../mobile/src/screens/gm/GmCampaignManageScreen.tsx) |
| `PG-02` Scheda PG, consultazione, ritratto, cronaca e PE | Web e App. Mostra dati di registro, valori disponibili dalla scheda e contenuto regolistico. La scheda Long mobile include ritratto, cronaca e progresso PE. | [Scheda web](../src/components/characters/character-sheet-panel.tsx) · [Scheda app](../mobile/src/screens/player/CharacterSheetScreen.tsx) · [QA personaggi](../tests/e2e/player/characters.spec.ts) |
| `PG-03` Scheda cartacea Long, scheda manuale e calcoli D&D | Web GM/Admin. Trascrive i dati, calcola bonus e consente correzioni rispettando il formato e la precedenza delle fonti. | [Editor](../src/components/characters/long-character-sheet-editor.tsx) · [Calcoli](../src/lib/character-rules-calc.ts) · [Test Long](../src/lib/__tests__/long-character-sheet-audit.test.ts) |
| `PG-04` Risorse vive della scheda, PF, slot, riposo e zaino | Web e App. Nelle Long il giocatore assegnato aggiorna risorse, attacchi, incantesimi, monete, inventario e note secondo i permessi. | [Editor giocatore](../src/components/characters/long-player-sheet-editors.tsx) · [Editor app](../mobile/src/components/player/LongSheetModals.tsx) · [Test stato mobile](../src/lib/__tests__/mobile-character-state.test.ts) |
| `PG-05` Sessione live, QR e scheda sincronizzata | GM Screen e scheda Web/App. Durante la condivisione il GM scrive i vitali e le risorse condivise, il giocatore consulta il proprio stato. | [Controlli live](../src/components/gm/session-live-controls.tsx) · [Test live](../supabase/tests/session_live.test.ts) · [Perimetro e flusso](SESSIONE_LIVE_GM_SCREEN.md) |
| `PG-06` Generatore classico, build PG e PDF V1 | Web. Genera schede e PDF dal percorso classico, usato anche dai dialoghi PG. | [Generatore](../src/app/generator/page.tsx) · [PDF](../src/app/api/sheet-pdf/route.ts) · [QA](../tests/e2e/gm/generator.spec.ts) |
| `PG-07` Generatore V2, PDF compatto e 13 classi | Web. Configura build, calcola regole ed esporta PDF, con pagina compagni quando applicabile. Comprende collegamento al flusso di creazione PG. | [Generatore V2](../src/app/generator-v2/page.tsx) · [PDF V2](../src/app/api/sheet-pdf-v2/route.ts) · [QA](../tests/e2e/gm/generator-v2.spec.ts) · [Dettagli classi](GENERATORE_V2_LAB.md) |
| `PG-08` Compendio, manuali, bestiario, regole e incantesimi | Web e App per i lettori dedicati. Ricerca regole, mostri e incantesimi nel compendio e negli strumenti compatibili. | [Compendio](../src/app/compendium/page.tsx) · [Ricerca manuali](../src/lib/actions/manual-search-actions.ts) · [Incantesimi app](../src/app/api/mobile/compendium/spells/route.ts) |
| `PG-09` Dadi digitali e generatore di nomi | Lancio dadi nell'app e negli strumenti GM web. Campo di generazione nomi nei flussi supportati. | [Dadi app](../mobile/src/components/player/DiceRollerModal.tsx) · [Dadi GM](../src/components/gm/screen-tactical/tactical-dice-roller.tsx) · [Nomi](../src/components/name-generator/name-generator-field.tsx) |

## Taverna

La Taverna è un percorso app per il giocatore di una Long con PG assegnato. Il [commit che introduce il modulo](https://github.com/alessandropetricciuolo/dnd-manager/commit/721d2ac531702a961547f507194bb87b3aa5ca40) documenta i sorgenti delle funzioni di base.

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `TAV-01` Classifica, progressione, punti cura, ricompense cumulative | Taverna → classifica. Il bonus assegnato alimenta il totale del PG. I traguardi sono Sciarpa del Focolare a 150, Coppa di Rame a 300, Lanterna Lucciola a 650 e Cappello del Locandiere a 1.100 punti. | [Classifica](../mobile/src/components/player/TavernLeaderboardModal.tsx) · [API](../src/app/api/mobile/campaigns/[id]/tavern-leaderboard/route.ts) · [Test punteggio](../mobile/src/lib/__tests__/tamagotchi-score.test.ts) |
| `TAV-02` Notifiche Bisogni del PG, avvisi fame/energia/umore/cura | Account → Bisogni del PG. Un avviso per statistica scesa a 30 o meno, riarmato a 40. Il tocco porta al bisogno in Taverna. | [Preferenze](../mobile/src/screens/account/AccountScreen.tsx) · [Dispatch](../src/lib/mobile/push-dispatch.ts) · [Migrazione](../supabase/migrations/20261205131000_mobile_tamagotchi_need_pushes.sql) |
| `TAV-03` Cura del PG, Tamagotchi, bisogni e azioni rapide | Taverna → indicatori. Sazietà, Energia, Umore e Cura, con decadimento e interazioni rapide. Lo stato del PG si sincronizza. | [Taverna](../mobile/src/screens/player/CharacterTamagotchiScreen.tsx) · [Test sincronizzazione](../mobile/src/lib/__tests__/tamagotchi-sync.test.ts) |
| `TAV-04` Sfida del locandiere, 2d6, Dado d'Ottone | Taverna → Gioca. Sfida in tre round e trofeo del PG alla prima vittoria. | [Sfida](../mobile/src/components/player/LocandiereDiceModal.tsx) · [Test dadi](../mobile/src/lib/__tests__/locandiere-dice.test.ts) |
| `TAV-05` Pentola, fuoco, pulizia e trofei di cura | Taverna → Sazietà, Energia o Cura. Minigiochi con ricompense a tempo, risultati Eccellenti e trofei permanenti. | [Minigiochi](../mobile/src/components/player/CareGamesModal.tsx) · [Test premi](../mobile/src/lib/__tests__/care-mini-games.test.ts) |
| `TAV-06` Specchio, Baule, guardaroba pixel-art | Taverna. Personalizzazione di volto, abiti, accessori e oggetti impugnati, salvata sul PG. Il Baule mostra le soglie dei cosmetici della Taverna e permette di equipaggiarli dopo lo sblocco. | [Guardaroba](../mobile/src/components/player/TamagotchiWardrobeModal.tsx) · [Test sprite](../mobile/src/lib/__tests__/retro-sprite.test.ts) · Verificare persistenza dopo riapertura. |

## Wiki e missioni

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `LOR-01` Wiki, Codex, diario e lore | Web e App. Consulta schede di luoghi, PNG, mostri, oggetti e lore. Per il giocatore la disponibilità segue formato e visibilità. App GM offre un lettore multi-campagna. | [Scheda web](../src/app/campaigns/[id]/wiki/[entityId]/page.tsx) · [Codex app](../mobile/src/components/wiki/WikiCodexReaderModal.tsx) · [QA Wiki](../tests/e2e/gm/wiki.spec.ts) |
| `LOR-02` Gestione Wiki, gallerie, import, archivio e ZIP | Web GM/Admin. Aggiunge, modifica e archivia schede, media e tag. Comprende import e download archivio. | [Strumenti Wiki](../src/components/wiki) · [Export archivio](../src/app/api/campaigns/[campaignId]/wiki-archive-zip/route.ts) |
| `LOR-03` Sblocco selettivo, segreti, Solo Admin e vista giocatore | Web e App GM. Assegna accessi per giocatore e protegge le informazioni riservate. Consultazione Solo Admin secondo il ruolo effettivo. | [Accessi PG](../src/components/characters/character-content-access-sheet.tsx) · [Accessi app](../mobile/src/components/gm/GmContentAccessModal.tsx) · [Regole Solo Admin](ADMIN_ONLY_CONTENT_M6.md) |
| `LOR-04` Documenti di campagna, archivio GM | Web e accesso Admin in lettura nell'app. Conserva documenti separati dalla normale consultazione giocatore. | [Documenti web](../src/app/campaigns/[id]/documenti/page.tsx) · [Wiki GM app](../mobile/src/screens/gm/GmWikiScreen.tsx) · [Test documenti](../supabase/tests/campaign_documents.test.ts) |
| `LOR-05` Relazioni, mappa concettuale e Wiki geografica | Web GM e relazioni consultabili nel Codex mobile. Collega persone, luoghi ed entità, con navigazione geografica e grafo concettuale. | [Grafo](../src/app/campaigns/[id]/gm-only/concept-map/page.tsx) · [Wiki geografica](../src/app/campaigns/[id]/gm-only/wiki-geografica/page.tsx) · [Relazioni](wiki-geografica-collegamenti.md) |
| `LOR-06` Atlante, mappe narrative, pin e overlay | Web e App. Consultazione delle mappe visibili con zoom. Gli strumenti Web GM gestiscono cartelle, upload, pin e sovrapposizioni. | [Galleria](../src/components/maps/map-gallery.tsx) · [Overlay](../src/components/maps/map-overlay-editor.tsx) · [Bacheca app](../mobile/src/screens/player/CampaignLoreScreen.tsx) |
| `LOR-07` Bacheca Missioni, ranghi e Classifica Gilde | Web e App per le campagne Long abilitate. Consultazione di missioni, tesori e gilde. Web GM gestisce le missioni e l'import. | [Bacheca Web](../src/components/missions/mission-board.tsx) · [Bacheca App](../mobile/src/screens/player/CampaignLoreScreen.tsx) · [QA missioni](../tests/e2e/gm/missions.spec.ts) |
| `LOR-08` Missioni personali, fuori egida, incontri e proiezione | Web GM/Admin. Gestisce missioni fuori egida, riferimenti Wiki, incontri e vista di proiezione. | [Azioni](../src/lib/actions/mission-actions.ts) · [Editor incontri](../src/components/missions/mission-encounter-editor.tsx) · [QA missioni personali](../tests/e2e/flows/personal-missions-ui.spec.ts) |

## Regia e proiezioni

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `GM-01` GM Screen, Schermo del Master e pannelli | Web GM. Console di campagna con pannelli, preset e flussi precedenti ancora nel codice. App GM apre la Regia unificata con Iniziativa e Tavolo & Party. | [GM Screen 2.0](../src/app/campaigns/[id]/gm-screen-v2/page.tsx) · [Schermo precedente](../src/app/campaigns/[id]/gm-screen/page.tsx) · [Regia app](../mobile/src/screens/gm/GmRegiaScreen.tsx) |
| `GM-02` Iniziativa, round, vitali, condizioni e concentrazione | Web e App GM. Gestisce combattenti, mostri, turni, PF e condizioni. Il tracker nativo supporta stato locale sul dispositivo e regia collegata. | [Tracker](../src/components/gm/initiative-tracker.tsx) · [App](../mobile/src/screens/gm/GmCombatTrackerScreen.tsx) · [QA GM Screen](../tests/e2e/gm/gm-screen.spec.ts) |
| `GM-03` Telecomando GM, pairing QR, controllo PC e dettatura | Web remoto e App GM. Abbina il telefono al GM Screen e controlla iniziativa o audio. I comandi vocali seguono proposta, conferma e ricevuta dal PC. | [Telecomando web](../src/app/gm-remote/j/[publicId]/page.tsx) · [Dettatura app](../mobile/src/components/gm/GmVoiceCommandSheet.tsx) · [Protocollo e prove](gm-remote-control.md) |
| `GM-04` Audio Forge, soundboard, SFX e Spotify | Web e telecomando App GM. Suoni rapidi, musica, cataloghi e playlist. | [GM Audio Forge](../src/components/gm/gm-audio-forge-sheet.tsx) · [Telecomando audio](../mobile/src/screens/gm/GmAudioRemoteScreen.tsx) · [Test audio](../src/lib/gm-audio-forge/__tests__/audio-regression.test.ts) |
| `GM-05` Note, file e strumenti del Master | Web GM. Appunti, file di campagna e azioni rapide nel pannello strumenti. | [Note](../src/components/gm/gm-notes.tsx) · [File](../src/components/gm/gm-files.tsx) · [QA strumenti](../tests/e2e/gm/gm-tools.spec.ts) |
| `GM-06` Calendario fantasy e tempo di campagna | Web GM. Configura giorni, calendario e passaggio del tempo. La scheda Long mobile mostra la data di gioco quando disponibile. | [Impostazioni](../src/components/gm/long-campaign-calendar-settings.tsx) · [Tempo](../src/components/gm/long-time-panel.tsx) · [Test calendario](../src/lib/actions/__tests__/long-calendar.test.ts) |
| `GM-07` Economia Long, tesori e registro di campagna | Web GM. Registra operazioni economiche di campagna e consulta lo stato dal pannello dedicato. | [Pannello economia](../src/components/gm/long-economy-panel.tsx) · [Azioni](../src/lib/actions/campaign-economy-actions.ts) |
| `GM-08` Scene tattiche, editor, dungeon casuale e import | Web GM/Admin. Modifica scene, griglia, muri e oggetti, con generazione casuale dove prevista. Perimetro degli import nel piano R6. | [Editor](../src/components/scene-editor/scene-editor-client.tsx) · [Dungeon](../src/components/scene-editor/random-dungeon-dialog.tsx) · [Test map-core](../src/lib/map-core/__tests__) · [Piano R6](R6_SCENE_MAP_FOW_REDESIGN_PLAN.md) |
| `GM-09` Workspace scene, fog of war, Vista dall'Alto | Web GM/Admin. Gestisce la scena e rivela l'esplorazione alla proiezione. Include il percorso Vista dall'Alto. | [Workspace](../src/components/scene-runtime/scene-workspace-client.tsx) · [Vista dall'Alto](../src/components/exploration/vista-dall-alto-client.tsx) · [Test runtime](../src/lib/scene-runtime/__tests__) |
| `GM-10` Proiezioni al tavolo, battaglia, immagini e video | Web GM e display di destinazione. Apre finestre dedicate per regia immagini, battaglia, scene e missioni. | [Regia immagini](../src/app/campaigns/[id]/gm-only/regia-immagini/proiezione/page.tsx) · [Battaglia](../src/app/campaigns/[id]/fight-projection/page.tsx) · [Proiezione tattica](../src/components/scene-runtime/tactical-projection-client.tsx) · [Test finestra](../src/lib/browser/__tests__/projection-window.test.ts) |

## Tornei

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `TOR-01` Torneo classico, tabellone, Megatimer e tavoli live · Legacy | Web GM e visualizzatori live. Gestione incontri, iniziativa, timer e tabellone classico. | [Gestione](../src/components/gm/gm-torneo-manager.tsx) · [Tabellone](../src/app/campaigns/[id]/torneo-tabellone/page.tsx) · [Vista live](../src/app/torneo-live/[livePublicId]/bracket/page.tsx) · [QA torneo](../tests/e2e/gm/torneo.spec.ts) |
| `TOR-02` Torneo 2.0, setup, classifica, bracket e timer | Web GM, remoto e viste pubbliche live. Console con incontri, stato del combattimento, cronometro e classifica. | [Console](../src/app/campaigns/[id]/torneo2/page.tsx) · [Board live](../src/app/torneo2-live/[publicId]/board/page.tsx) · [Remoto](../src/app/torneo2/remote/[publicId]/page.tsx) · [Test torneo 2](../src/lib/torneo2/__tests__) |

## Assistente e integrazioni

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `AI-01` Command Center, assistente GM e azioni manuali | Web GM/Admin. Area di lavoro con azioni manuali e proposte assistite, validate e tracciate per le modifiche ufficiali. | [Command Center](../src/app/command-center/page.tsx) · [Registro azioni](action-registry.md) · [Test azioni](../src/modules/command-center/actions/__tests__) |
| `AI-02` Assistente V2, conversazioni, architetto e bozze | Web GM/Admin. Conversazioni e proposte per preparazione campagna, narrativa, Wiki e missioni con salvataggio tramite i flussi autorizzati. | [Assistente V2](../src/modules/command-center/ai-v2) · [Architetto](../src/components/campaigns/campaign-ai-architect-panel.tsx) · [Test V2](../src/modules/command-center/ai-v2/__tests__) |
| `AI-03` Generazione e rifinitura testi | Web GM. Moduli per generare o rivedere testi di Wiki e personaggi e portarli nel relativo editor. | [Chat Wiki](../src/components/wiki/wiki-text-gen-chat.tsx) · [Chat PG](../src/components/characters/character-text-gen-chat.tsx) |
| `AI-04` Immagini IA, riferimenti, stili e rifinitura | Web GM/Admin. Genera e modifica immagini con stile e riferimenti. Admin dispone di stili globali, diagnostica prompt e benchmark. | [Rifinitura](../src/components/wiki/wiki-image-refine-chat.tsx) · [Stile campagna](../src/app/campaigns/[id]/settings/ai-style/page.tsx) · [Diagnostica](../src/app/admin/ai-image-prompt-debug/page.tsx) · [Benchmark](../src/app/admin/image-benchmark/page.tsx) |
| `AI-05` Memoria campagna, query, export e anteprime IA · Lab | Web GM/Admin. Ricerca e anteprima del contesto, regole, narrativa e immagini con strumenti di valutazione. | [Anteprima](../src/app/campaigns/[id]/gm-only/ai-memory-preview/page.tsx) · [Export](../src/lib/actions/campaign-memory-export-actions.ts) · [Test anteprima](../src/lib/ai-core/__tests__) |
| `INT-01` MCP, accesso per agenti e OAuth | Endpoint MCP Web. Espone gli strumenti autorizzati su campagne, Wiki, missioni e media. Consenso per il client OAuth. | [Endpoint](../src/app/mcp/route.ts) · [Consenso](../src/app/oauth/consent/page.tsx) · [Test](../src/lib/mcp-api/__tests__) |
| `INT-02` Telegram, media, backup e avvisi operativi | Servizi Web. Notifiche operative, gestione file tramite Telegram e backup amministrativo. Per le immagini consultare anche i flussi di export. | [Webhook](../src/app/api/telegram-webhook/route.ts) · [Notifiche](../src/lib/telegram-notifier.ts) · [Backup](../src/app/api/admin/backup-to-telegram/route.ts) |

## Amministrazione

| ID · Funzionalità e sinonimi | Dove e come funziona | Codice e verifica mirata |
| --- | --- | --- |
| `ADM-01` Utenti, ruoli, campagne giocatori e accesso review | Web Admin. Gestisce utenti e accessi. La configurazione mobile review limita il GM di prova alla campagna demo prevista. | [Scheda utente](../src/app/admin/users/[id]/page.tsx) · [Giocatori e campagne](../src/app/admin/player-campaigns/page.tsx) · [Test review GM](../supabase/tests/mobile_review_gm.test.ts) |
| `ADM-02` Moderazione account e Whisper, richieste di cancellazione | Web Admin. Gestisce segnalazioni e cancellazioni. I controlli di sicurezza utente si collegano ai flussi Whisper. | [Sicurezza account](../src/app/admin/account-safety/page.tsx) · [Controlli Whisper](../src/components/whisper-safety-controls.tsx) · [Test moderazione](../supabase/tests/admin_account_safety.test.ts) |
| `ADM-03` CRM, contatti e lead | Web Admin. Consulta contatti e dati operativi della community. | [CRM](../src/app/admin/crm/page.tsx) · [Azioni lead](../src/lib/actions/leads.ts) · [QA operazioni](../tests/e2e/admin/operations.spec.ts) |
| `ADM-04` Comunicazioni email | Web Admin e pannello campagna. Composizione e invio ai destinatari previsti, anche per campagna dove abilitato. | [Admin email](../src/app/admin/communications/page.tsx) · [Email campagna](../src/components/campaigns/campaign-email-panel.tsx) |
| `ADM-05` Import amministrativo e catalogo personaggi | Web Admin. Importa dati dai flussi dedicati e alimenta il catalogo usato dal registro PG. | [Import](../src/app/admin/import/page.tsx) · [Catalogo PG](../src/app/admin/character-catalog-import/page.tsx) |
| `ADM-06` Manuali D&D, base conoscenza e ingestione RAG | Web Admin. Import e indicizzazione dei manuali usati dalla ricerca. | [Knowledge](../src/app/admin/knowledge/page.tsx) · [Ingestione](../src/lib/actions/ingest-manuals.ts) · [Test ricerca](../src/lib/actions/__tests__/manual-search-actions.test.ts) |
| `ADM-07` Libreria audio globale | Web Admin. Gestione del catalogo audio e delle playlist rese disponibili alla regia. | [Libreria](../src/app/admin/audio-library/page.tsx) · Provare anteprima e disponibilità dalla Regia. |
| `ADM-08` Media export, download immagini e archivi | Web Admin e controlli media dove previsti. Scarica o esporta gli asset secondo accesso e selezione. | [Esportazione](../src/app/admin/media-export/page.tsx) · [Download](../src/app/api/media-download/route.ts) |
| `ADM-09` Vault, conti e accessi | Web, area riservata. Dashboard, gestione dei conti e delle abilitazioni del Vault. | [Vault](../src/app/vault/page.tsx) · [Conti](../src/app/vault/conti/page.tsx) · [Accessi](../src/app/vault/accessi/page.tsx) |
| `ADM-10` Forge, prodotti, magazzino, vendite e report | Web, area riservata. Gestione operativa di prodotti, giacenze, vendite, rendiconti e accessi. | [Forge](../src/app/forge/page.tsx) · [Vendita](../src/app/forge/vendite/nuova/page.tsx) · [Magazzino](../src/app/forge/magazzino/page.tsx) · [Report](../src/app/forge/report/page.tsx) |

## Percorsi di verifica

Le suite in tabella sono riferimenti per il prossimo intervento. Per il censimento sono stati ispezionati i percorsi e l'esistenza dei riferimenti.

- Web pubblico, Giocatore, GM e Admin. [Suite Playwright](../tests/e2e)
- App iOS e Android. [Suite mobile](../package.json) · [Evidenze storiche](mobile-validation.md) · [Collaudo sui dispositivi](mobile-release.md#matrice-minima-per-la-beta)
- Generatore PDF. [Documentazione di collaudo per classe](GENERATORE_V2_LAB.md) · [Test unitari](../src/lib/sheet-generator/__tests__)
- Route di prova. `/test-missions-ui` è il punto di prova per `LOR-08`. [Route](../src/app/test-missions-ui/page.tsx)
