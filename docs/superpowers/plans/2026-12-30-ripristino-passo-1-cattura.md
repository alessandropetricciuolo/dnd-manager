# Ripristino, passo 1: cattura delle versioni (`ADM-12`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Da quando è rilasciato, ogni modifica o eliminazione di Wiki e schede PG lascia una copia recuperabile per 90 giorni.

**Architecture:** Un trigger generico nel database scrive le righe precedenti in `content_versions`, nella stessa transazione della modifica. Il server aggiunge un identificativo di richiesta e smette di cancellare i PDF sostituiti. Ripristino (passo 2), ricreazione e pulizia (passo 3) avranno piani propri.

**Tech Stack:** Supabase Postgres (migrazione SQL, plpgsql), Next.js 14.2, supabase-js, `tsx --test` con PGlite.

**Spec:** [2026-12-30-ripristino-operazioni-design.md](../specs/2026-12-30-ripristino-operazioni-design.md)

**Esecuzione:** codice affidato a subagenti economici (`sonnet` per migrazione e permessi, `haiku` per le modifiche meccaniche), revisione e verifica nella sessione principale.

## Global Constraints

- Lavorare su un ramo `ripristino-cattura` creato da `main`. Il primo commit include spec, piano e registro.
- Conservazione: `expires_at = created_at + interval '90 days'`.
- Accorpamento: stesso autore, stessa riga, operazione `update`, entro `interval '10 minutes'`.
- Stato di gioco, mai motivo di una nuova versione. Colonne: `hit_points, coins_gp, coins_sp, coins_cp, current_xp, tavern_score, tamagotchi_state, pos_x_grid, pos_y_grid, time_offset_hours, calendar_current_date, calendar_anchor_date, calendar_anchor_hours, updated_at`. Chiavi di `rules_snapshot`: `temp_hp, death_saves, usedSpellSlots, inspiration, exhaustion, usedArcanum, hit_dice.current, features[].usesCurrent` (le toglie `sheet_without_play_state`; `hit_dice.total` e `die` contano solo se diversi dalla scheda, `personality` resta tracciata). Per la Wiki: `updated_at, mcp_revision`.
- `content_versions`: nessun privilegio a `PUBLIC`, `anon`, `authenticated`. `service_role` ha solo `SELECT`.
- Se la cattura fallisce, fallisce la modifica.
- Prima di ogni commit: controllare `docs/FUNZIONALITA.md`; i messaggi citano `ADM-12`.
- Migrazione in produzione e deploy solo dopo autorizzazione esplicita di Alessandro.

## Review Focus

- Scritture senza utente né intestazioni (cron, script, SQL diretto): si salvano normalmente, autore nullo.
- A modifica, poi B, poi di nuovo A entro 10 minuti: tre versioni, nessun accorpamento.
- Eliminazione di un'intera campagna: la cattura non la blocca.
- Modifica di soli PF o slot durante una sessione live: nessuna versione, nessuna voce di registro.
- Cancellazione di un GM che possiede vecchi PDF conservati: la funzione esistente la ferma con «File da gestire nello Storage». È un messaggio atteso, da segnalare ad Alessandro in consegna.
- Cancellazione account nel passo 1: le versioni vengono rimosse subito, i vecchi PDF rimasti senza riferimenti restano fino alla pulizia del passo 3. Il piano del passo 3 deve eliminarli, e il passo 3 va rilasciato entro 30 giorni dal passo 1 se nel frattempo arriva una richiesta di cancellazione.

---

### Task 1: Tabella e cattura di Wiki e personaggi

**Files:**
- Create: `supabase/migrations/20261230120000_content_versions.sql`
- Test: `supabase/tests/content_versions.test.ts`

**Interfaces:**
- Produces:
  - `public.content_versions(id bigint identity pk, created_at, last_at timestamptz, expires_at timestamptz, request_keys text[], actor_id uuid, table_name text, row_id text, operation text check in ('insert','update','delete'), old_row jsonb, new_row jsonb, changed jsonb)`
  - `changed`: `{campo: md5(valore successivo::text)}` per i campi ripristinabili cambiati; serve al passo 2 per i conflitti. `'{}'` per insert e delete.
  - `public.capture_content_version()` trigger, `SECURITY DEFINER SET search_path = ''`
  - Chiave richiesta: `coalesce(nullif(headers->>'x-bd-request',''), 'tx:' || txid_current())`
  - Autore: stessa regola di `record_admin_operation` (`auth.uid()`, oppure `x-bd-actor` solo con `service_role`)
  - `row_id`: `to_jsonb(row)->>'id'`, altrimenti `md5` della riga

- [ ] **Step 1: Scrivere i test che falliscono.** `setup()` sul modello di `supabase/tests/admin_operations.test.ts` (stessi ruoli e funzioni `auth`), con tabelle minime, incluse le colonne `rules_snapshot jsonb`, `hit_points`, `coins_gp`, `updated_at`; poi esegue la nuova migrazione.

```ts
test("an update keeps the previous row, play state alone creates nothing", ...)
  // UPDATE wiki_entities SET content = '{"body":"b"}' -> 1 riga, operation 'update',
  // old_row.content deepEqual {body:'a'}, Object.keys(changed) deepEqual ['content'],
  // expires_at - created_at === 90 giorni
  // UPDATE campaign_characters SET hit_points = 3, coins_gp = 9 -> 0 versioni
  // UPDATE ... SET rules_snapshot = jsonb_set(rules_snapshot,'{usedSpellSlots}','{"1":1}') -> 0 versioni
  // UPDATE ... SET rules_snapshot = jsonb_set(rules_snapshot,'{character_sheet}','{"hpMax":9}') -> 1 versione
test("close saves by the same author merge, other authors and deletes do not", ...)
  // A, A -> 1 versione: old_row del primo, changed del secondo, 2 request_keys
  // A, B, A -> 3 versioni
  // A, poi created_at arretrato di 11 minuti, A -> 2
  // update e DELETE subito dopo -> 2, la seconda con old_row completo
test("versions are unreadable and unwritable outside the server, rollback leaves none", ...)
  // authenticated: SELECT -> /permission denied/ ; service_role: DELETE -> /permission denied/
  // UPDATE senza actor né request.headers -> salvato, actor_id null, request_keys[0] inizia con 'tx:'
  // transazione annullata -> 0 versioni
```

- [ ] **Step 2: Eseguire e vedere il fallimento.** Run: `npx tsx --test supabase/tests/content_versions.test.ts`. Expected: FAIL, il file di migrazione non esiste.
- [ ] **Step 3: Scrivere la migrazione** (in `BEGIN; … COMMIT;`): tabella, RLS abilitata, indici su `(table_name, row_id, created_at DESC)` e `expires_at`, funzione, trigger `AFTER UPDATE OR DELETE` su `wiki_entities` e `campaign_characters`. L'accorpamento vale solo se la versione più recente di quella riga è un `update` dello stesso autore.
- [ ] **Step 4: Rieseguire.** Expected: PASS.
- [ ] **Step 5: Commit** `ADM-12 Cattura le versioni di Wiki e personaggi`.

### Task 2: Collegamenti, registro e cancellazione account

**Files:**
- Modify: `supabase/migrations/20261230120000_content_versions.sql`
- Modify: `src/app/admin/operations/page.tsx` (in `fieldNames`: `rules_snapshot: "Scheda"`)
- Modify: `src/types/database.types.ts` (tipo di `content_versions` e `request_key`)
- Test: `supabase/tests/content_versions.test.ts`

**Interfaces:**
- Consumes: `capture_content_version()`.
- Produces:
  - Trigger sui collegamenti:

| Tabella | Eventi |
|---|---|
| `wiki_relationships`, `entity_permissions`, `explorations` | `INSERT` (in `new_row`), `UPDATE`, `DELETE` |
| `mission_encounter_monsters`, `gazette_event_entities`, `eldaria_mcp_grants`, `eldaria_mcp_summaries`, `torneo_team_members`, `torneo2_team_members`, `torneo2_match_participants`, `session_hour_awards`, `tavern_score_events`, `session_live_characters` | `DELETE` |
| `map_pins.link_entity_id`, `maps.wiki_entity_id`, `regia_extras.venue_id` e `promoted_id`, `session_xp_awards.character_id`, `torneo_matches.winner_character_id`, `torneo2_matches.winner_character_id` | `UPDATE` solo quando la colonna passa da valorizzata a `NULL` |

  - `admin_operation_events.request_key text`, valorizzata da `record_admin_operation()` con la stessa regola del Task 1
  - `record_admin_operation()` traccia `rules_snapshot` confrontandolo senza le chiavi di gioco; il trigger `admin_operations_characters` include `rules_snapshot` in `UPDATE OF`
  - `public.purge_content_versions_for_user(p_user_id uuid)`, chiamata da `complete_barber_account_deletion` **dopo** `DELETE FROM auth.users`

- [ ] **Step 1: Scrivere i test che falliscono** (il setup carica anche `20261226183400_admin_operations.sql` e quanto richiede):

```ts
test("deleting a Wiki entry keeps every cascaded and unlinked row", ...)
  // voce con relazione, permesso, exploration, pin, gazette link -> DELETE
  // versioni: table_name include tutte le sei tabelle; pin.old_row.link_entity_id === wiki
test("deleting a whole campaign still succeeds", ...)
test("a sheet edit appears in the log and shares the request key with its version", ...)
  // headers {"x-bd-request":"req-1"}; UPDATE character_sheet -> evento action 'update',
  // fields ['rules_snapshot'], previous_values {} ; event.request_key === 'req-1' === version.request_keys[0]
  // UPDATE solo usedSpellSlots -> nessun evento
test("account deletion removes that player's versions and anonymises authorship", ...)
  // dopo purge: nessuna old_row/new_row con assigned_to, player_id o user_id = utente,
  // nessuna versione dei suoi PG, actor_id null sulle versioni altrui da lui scritte
```

- [ ] **Step 2: Eseguire e vedere il fallimento.** Expected: FAIL sui quattro nuovi test.
- [ ] **Step 3: Estendere la migrazione.** `record_admin_operation` e `complete_barber_account_deletion` vanno ridefinite con `CREATE OR REPLACE` copiando il corpo vigente e aggiungendo solo quanto sopra. La vista `admin_operation_log` non cambia.
- [ ] **Step 4: Verificare.** Run: `npx tsx --test supabase/tests/content_versions.test.ts supabase/tests/admin_operations.test.ts supabase/tests/admin_account_safety.test.ts supabase/tests/session_live.test.ts && npx tsc --noEmit`. Expected: tutto PASS.
- [ ] **Step 5: Commit** `ADM-12 ADM-11 Cattura collegamenti, schede nel registro e rimozione account`.

### Task 3: Identificativo di richiesta

**Files:**
- Modify: `src/utils/supabase/operation-origin.ts`, `src/utils/supabase/server.ts`, `src/utils/supabase/admin.ts`, `src/lib/mcp-api/auth.ts`
- Test: `src/utils/supabase/__tests__/operation-origin.test.ts`

**Interfaces:**
- Produces: `requestKeyHeaders(source?: Pick<Headers, "get">): { "x-bd-request"?: string }`. Legge `x-vercel-id` da `source`, altrimenti da `headers()` di `next/headers`; fuori da una richiesta restituisce `{}` senza errori.

- [ ] **Step 1: Test.** `requestKeyHeaders(new Headers({"x-vercel-id":"fra1::abc"}))` deepEqual `{"x-bd-request":"fra1::abc"}`; `requestKeyHeaders(new Headers())` e `requestKeyHeaders()` deepEqual `{}`.
- [ ] **Step 2: Vedere il fallimento.** Run: `npx tsx --test src/utils/supabase/__tests__/operation-origin.test.ts`.
- [ ] **Step 3: Implementare e aggiungere l'intestazione** nei tre client. `admin.ts` la invia anche senza `operation`. In `mcp-api/auth.ts` usare `request.headers`.
- [ ] **Step 4: Verificare.** Stesso comando, poi `npx tsc --noEmit && npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `ADM-12 Raggruppa le scritture di una richiesta`.

### Task 4: Conservare i PDF sostituiti o eliminati

**Files:**
- Modify: `src/app/campaigns/character-actions.ts` (`updateCharacter`, `deleteCharacter`, salvataggio della scheda generata)
- Test: `src/lib/character-sheets/__tests__/retention.test.ts`

Si tolgono le tre rimozioni del **vecchio** file: `oldSheetPath` in `updateCharacter`, `normalizedSheetPath` in `deleteCharacter`, `normalizedPrevPath` nel salvataggio della scheda generata. Restano tutte le rimozioni dei caricamenti falliti.

- [ ] **Step 1: Test** sul sorgente di `character-actions.ts`: non contiene `remove([oldSheetPath])`, `remove([normalizedSheetPath])`, `remove([normalizedPrevPath])`; contiene ancora `remove([newlyUploadedPath])`.
- [ ] **Step 2: Vedere il fallimento.** Run: `npx tsx --test src/lib/character-sheets/__tests__/retention.test.ts`.
- [ ] **Step 3: Rimuovere le tre chiamate** e le variabili rimaste senza uso.
- [ ] **Step 4: Verificare.** Stesso comando, poi `npx tsc --noEmit && npm run lint`.
- [ ] **Step 5: Commit** `ADM-12 PG-01 Conserva i PDF delle schede`.

### Task 5: Prova sul database di prova, registro e consegna

**Files:**
- Modify: `docs/FUNZIONALITA.md` (stato di `ADM-12`)

- [ ] **Step 1:** Applicare la migrazione a `barber-dragons-test` e verificare i nomi di tabelle e colonne del Task 2. Modificare ed eliminare una voce e un PG di prova; controllare le righe in `content_versions`.
- [ ] **Step 2:** Eseguire gli advisor di sicurezza Supabase. Expected: nessuna nuova segnalazione sugli oggetti creati.
- [ ] **Step 3:** Contare quante immagini su Google Drive non hanno `telegram_fallback_id` (sola lettura in produzione) e riportare il numero ad Alessandro (`INT-02`).
- [ ] **Step 4:** Aggiornare `ADM-12` a «Passo 1 implementato, non rilasciato» e fare commit.
- [ ] **Step 5:** Chiedere ad Alessandro l'autorizzazione a migrazione e deploy in produzione. Dopo il rilascio: una modifica di prova reale deve comparire in `ADM-11` e in `content_versions`; registrare l'evidenza nella sezione Rilasci.

**Se in produzione i salvataggi falliscono**, disattivare la cattura senza perdere le versioni:

```sql
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tgname, tgrelid::regclass AS t FROM pg_trigger
    WHERE tgfoid = 'public.capture_content_version'::regproc
  LOOP EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', r.t, r.tgname); END LOOP;
END $$;
```
