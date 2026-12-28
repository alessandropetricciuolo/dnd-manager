# Contenimento e rimozione delle organizzazioni GMFlow

## Contenimento prima dell'evento del 27 dicembre

La [migrazione 20261223144336](../supabase/migrations/20261223144336_contain_legacy_organization_access.sql) abilita RLS su `organization_invites` e `organization_members`, revoca i privilegi diretti a `PUBLIC`, `anon` e `authenticated` e chiude ai tre ruoli le due RPC di creazione workspace. Conserva i privilegi di `service_role`. Le tre policy su grant, entitlement e obbligazioni usano lo stesso criterio di membership tramite `is_org_member`, che verifica l'utente corrente. La transazione si annulla se una dipendenza non corrisponde allo schema atteso o se un lock non si ottiene entro cinque secondi.

Il [test PostgreSQL isolato](../supabase/tests/legacy_organization_access.test.ts) confronta prima e dopo la visibilità di grant, entitlement e obbligazioni per anonimo, membro, altro membro, super admin e utente senza membership. Verifica anche i privilegi effettivi su tabelle e RPC, la vista interna con `service_role`, il trigger di registrazione, i permessi di campagna per GM e giocatore e la riapplicazione della migrazione. Passano inoltre i 181 test mobile e 32 test mirati su associazione alle campagne, accesso Web, autorizzazioni e MCP.

### Verifica nell'ambiente Supabase isolato

Usare uno staging con lo schema effettivo di produzione e soli utenti e dati fittizi. Prima di applicare la singola migrazione, conservare in uno spazio riservato le definizioni delle tre policy modificate, i grant effettivi delle due tabelle e delle due RPC e lo stato RLS delle tabelle. Il registro remoto delle migrazioni contiene versioni divergenti dal checkout, confermate il 22 dicembre. Applicare e registrare soltanto la migrazione di contenimento dopo avere confrontato lo storico, evitando un push cumulativo.

| Flusso | Esito atteso |
| --- | --- |
| Data API senza login e con un account ordinario | Lettura e mutazioni dirette delle due tabelle e accesso alle due RPC negati. |
| Registrazione e login Web, iOS | Nuovo profilo Giocatore dopo registrazione via email. Login email e provider social già configurati funzionanti. |
| Campagne, Eldaria, Regia GM | GM autorizzato mantiene accesso e gestione. Giocatore ammesso vede la campagna, giocatore estraneo ne resta escluso. Il GM gestisce l'ammissione fittizia. |
| Servizi interni, connettore Eldaria | La vista interna resta leggibile con il ruolo di servizio. Il connettore autenticato legge una campagna fittizia e rispetta il suo perimetro di accesso. |
| Security Advisor | Le segnalazioni RLS sulle due tabelle scompaiono. Il controllo dei privilegi di esecuzione conferma la revoca sulle due RPC. |

Il test locale usa PGlite e dati sintetici. Il controllo di produzione è stato limitato a catalogo, Advisor e conteggi aggregati. Il progetto risultava privo di branch Supabase di staging. Il collaudo HTTP, il login su iPhone e la prova end-to-end del connettore restano da eseguire sullo staging.

## Rimozione definitiva dopo il contenimento

Il 22 dicembre si contavano 6 organizzazioni, 6 membership, 0 inviti e 0 legami con le 26 campagne. Anche `access_grants`, `access_entitlements`, `ai_budget_ledgers`, `ai_budget_ledger_entries` e `ai_usage_logs` risultavano prive di righe. Le dipendenze di schema sono ancora presenti.

1. Verificare che non siano comparsi riferimenti con `organization_id` valorizzato in `campaigns` e nelle cinque tabelle sopra. Controllare chiamate recenti ai workspace e alla vista `access_legacy_alpha_candidates`. Fare un backup riservato di schema, grant e righe delle tre tabelle e provare il ripristino in isolamento.
2. Scollegare i controlli delle campagne. Da `can_view_campaign` e `can_manage_campaign_as_gm` rimuovere soltanto l'alternativa per org admin. Conservare il controllo della riga campagna con ID e GM, aggiornando le tre policy di inserimento, modifica e cancellazione e `user_can_view_campaign_member_row`. Ritirare la sola policy org-admin di `campaign_staff`. Mantenere visibilità pubblica, titolarità della campagna, ruoli globali, staff assegnato e membership di campagna secondo i controlli attuali.
3. Rimuovere il ramo organizzazione dalle tre policy di accesso conservando gli accessi per utente e super admin. Verificare la dismissione della vista `access_legacy_alpha_candidates`. Il vincolo `access_grants_alpha_requires_org_chk` richiede un'organizzazione per i grant alpha. Prima di rimuovere la colonna, verificare che grant alpha e scope organizzazione siano fuori uso e impedirne l'introduzione se il flusso è ritirato. Preservare l'aggiornamento Premium per utente in `admin_set_user_ai_premium_dual_write`, che oggi nomina `organization_id` nell'inserimento degli entitlement.
4. Preparare una migrazione separata con un controllo che interrompe l'operazione se uno dei sei riferimenti a organizzazioni è valorizzato. Rimuovere le sei colonne e i relativi vincoli e indici, le funzioni dedicate alle organizzazioni, la vista legacy e le tre tabelle con `RESTRICT`. Ricontrollare anche il testo delle funzioni SQL e PL/pgSQL, perché alcune dipendenze nei corpi non vengono registrate da PostgreSQL.
5. In isolamento confrontare il comportamento prima e dopo per ospite, giocatore ammesso, giocatore estraneo, GM assegnato, GM globale, Admin e servizio. Verificare iscrizioni alle sessioni, ammissione Eldaria e visibilità dei membri, schede, Wiki, mappe, connettore e toggle Premium. Ripetere dopo avere aggiunto un riferimento fittizio a un'organizzazione e verificare che la migrazione si annulli integralmente.

La rimozione è in preparazione e ha un rilascio separato dal contenimento. ID di riferimento `ACC-01`, `ACC-02`, `CAM-01`–`CAM-04`, `SES-02` e `INT-01`.

## Rilascio del contenimento (23 dicembre 2026)

Applicata in produzione con autorizzazione di Alessandro tramite Supabase MCP. La versione remota registrata è `20261223144336` (file locale rinominato a parità di SQL). Verificati RLS attivi su entrambe le tabelle, privilegi anon e authenticated revocati, service_role mantenuto, entrambe le RPC revocate ai client, tre policy migrate e conteggi invariati prima/dopo. Security Advisor: rimossi i due errori e gli avvisi sulle due RPC; l'assenza di policy sulle tabelle legacy è intenzionale. La lettura delle campagne via connettore Admin funziona. Il collaudo completo Web/iOS/ruoli resta da completare; nessuna tabella eliminata.
