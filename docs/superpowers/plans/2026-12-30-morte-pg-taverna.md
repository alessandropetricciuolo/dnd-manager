# Morte e resurrezione del PG in Taverna: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** un PG con tutte le barre a 0 per 48 ore muore; la resurrezione azzera punteggio, trofei e oggetti.

**Architecture:** una funzione pura condivisa ricava lo stato di vita da barre, `lastUpdatedAt`, `dyingSince` e data di accensione. Il server decide, l'app mostra, il database genera la notifica. La funzione resta spenta finché `death_active_since` è vuoto.

**Tech Stack:** TypeScript (Expo / Next.js), Supabase Postgres, `node:test` con tsx, PGlite.

**Spec:** [docs/superpowers/specs/2026-12-30-morte-pg-taverna-design.md](../specs/2026-12-30-morte-pg-taverna-design.md)

## Global Constraints

- Solo campagne `long`, PG con giocatore assegnato. Nessun effetto sulla scheda o sulle regole D&D 5e.
- In fin di vita per 48 ore; il PG risorge con le quattro barre a 50.
- Calo orario invariato: fame 4.5, umore 3.5, energia 3, cura 2.5.
- Si azzerano: `tavern_score`, Dado d'Ottone, trofei di cura e conteggi, Coppa di Rame, oggetti a traguardo indossati.
- Restano: aspetto libero, record della vita migliore, numero di morti, storico `tavern_score_events`.
- Testi in italiano. Commit solo con l'autorizzazione di Alessandro, su un ramo dedicato (`codex/morte-pg-taverna`).

## Review Focus

1. Cambiare aspetto (o un premio trofeo) mentre il PG è in fin di vita: il conto non riparte.
2. Cura fatta senza rete prima della morte e inviata dopo: il PG si salva.
3. Azioni in coda della vita precedente inviate dopo la resurrezione: scartate, nessun punto.
4. Resurrezione avviata da due telefoni: un solo azzeramento, una sola morte contata.
5. Funzione spenta con barre a zero da settimane: nessuno muore.

## File

| File | Responsabilità |
|---|---|
| `mobile/src/lib/tavern-life.ts` (nuovo) | Stato di vita e resurrezione, funzioni pure |
| `mobile/src/lib/character-tamagotchi.ts` | Nuovi campi di stato e `dyingSince` nel calo |
| `mobile/src/lib/tamagotchi-mutation-processor.ts` | Blocchi e resurrezione lato server |
| `src/app/api/mobile/characters/[id]/tamagotchi/route.ts` | Data di accensione, azzeramento atomico |
| `supabase/migrations/20261230130000_tavern_pg_death.sql` (nuovo) | Impostazione di accensione e notifica |
| `src/lib/mobile/push.ts`, `push-dispatch.ts` | Testo e categoria della notifica |
| `mobile/src/lib/tamagotchi-sync.ts`, `hooks/useCharacterTamagotchi.ts` | Coda senza rete e stato di vita nell'app |
| `mobile/src/components/player/TavernDeathPanel.tsx` (nuovo), `CharacterTamagotchiScreen.tsx` | Conto alla rovescia, lapide, rito |
| `mobile/src/contexts/PushNotificationsContext.tsx`, `PushNotificationRouter.tsx` | Apertura dalla notifica |

---

### Task 1: Stato di vita

**Files:**
- Create: `mobile/src/lib/tavern-life.ts`
- Modify: `mobile/src/lib/character-tamagotchi.ts`
- Test: `mobile/src/lib/__tests__/tavern-life.test.ts`

**Interfaces:**
- Produces:
  - nuovi campi opzionali di `TamagotchiState`: `dyingSince?: string`, `bornAt?: string`, `deaths?: number`, `bestScore?: number`
  - `zeroSinceIso(state, nowIso): string | null` (in `character-tamagotchi.ts`): `state.dyingSince`, altrimenti `lastUpdatedAt + max(barra / calo)` se non è nel futuro
  - `TAVERN_DYING_HOURS = 48`, `RESURRECTION_BAR = 50`
  - `getTavernLife(state, activeSinceIso: string | null, nowIso): { status: 'alive' } | { status: 'dying' | 'dead'; diesAt: string }`
  - `resurrectTamagotchi(state, score: number, characterName: string, nowIso): TamagotchiState`

- [ ] **Step 1: test che falliscono.** Con `lastUpdatedAt = '2027-01-01T00:00:00Z'` e tutte le barre a 100 (zero dopo 40 ore):
  - `getTavernLife(s, null, +1000h)` è `alive`
  - acceso dal 2026-12-01: a +39h `alive`; a +40h `dying` con `diesAt` = +88h; a +88h `dead`
  - barre a 0 e accensione a +500h: a +501h `dying`, `diesAt` = +548h
  - `applyTamagotchiDecay` a +45h imposta `dyingSince` = +40h; `applyTamagotchiAppearance` successiva lo conserva e `diesAt` resta +88h
  - `applyTamagotchiAction(..., 'pet')` in fin di vita cancella `dyingSince` e torna `alive`
  - `normalizeTamagotchiState` conserva i quattro campi nuovi e scarta date non valide o numeri negativi
  - resurrezione con punteggio 700, `bestScore` 500, `deaths` 1, trofei, `tavernRewardUnlocked`, sciarpa e lanterna indossate: barre 50, `tavernScore` 0, `bestScore` 700, `deaths` 2, `bornAt` = ora, nessun trofeo o conteggio, sciarpa e lanterna tolte, colori conservati, `stateVersion` +1, `appliedMutationIds` conservati
- [ ] **Step 2:** `npx tsx --test mobile/src/lib/__tests__/tavern-life.test.ts` → FAIL.
- [ ] **Step 3:** implementare le interfacce. `dyingSince` si aggiorna in un solo punto, usato da ogni stato prodotto da calo e cure: presente se le quattro barre sono a 0, assente appena una è sopra 0. Gli oggetti a traguardo sono quelli di `TAVERN_WEARABLES`.
- [ ] **Step 4:** stesso comando → PASS.
- [ ] **Step 5:** commit `TAV-03 Stato di vita del PG in Taverna`.

### Task 2: Server

**Files:**
- Modify: `mobile/src/lib/tamagotchi-mutation-processor.ts`, `src/app/api/mobile/characters/[id]/tamagotchi/route.ts`
- Test: `mobile/src/lib/__tests__/tavern-death-processor.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `ParsedTamagotchiPostBody` accetta `{ kind: 'resurrect'; mutationId: string }`
  - `processTamagotchiPostMutation` riceve `deathActiveSince: string | null`
  - `TamagotchiCasStore.compareAndSwap(expectedStateVersion, nextState, score?, options?: { resetScore: true })`
  - risposte GET e POST includono `deathActiveSince`

- [ ] **Step 1: test che falliscono**, con uno store in memoria:
  - PG morto: `action`, `care_game_reward`, `dice_reward`, `innkeeper_trophy`, `set_appearance` danno `applied: false`, 0 punti, messaggio che contiene «è morto»
  - cura con `occurredAt` precedente a `diesAt`, elaborata dopo: `applied: true` e PG vivo
  - `resurrect` su PG morto: `applied: true`, `tavernScore` 0, lo store riceve `{ resetScore: true }`
  - `resurrect` su PG vivo o in fin di vita: `applied: false`
  - due `resurrect` con `mutationId` diversi: `deaths` vale 1
  - mutazione con `occurredAt` precedente a `bornAt`: `applied: false`, 0 punti
  - `resurrect` senza `mutationId`: `parseTamagotchiPostBody` restituisce `null`
- [ ] **Step 2:** `npx tsx --test mobile/src/lib/__tests__/tavern-death-processor.test.ts` → FAIL.
- [ ] **Step 3:** implementare. Il controllo su `bornAt` usa l'`occurredAt` originale, prima di `resolveEffectiveMutationTimestamp`; lo stato di vita usa l'ora effettiva. La route legge `death_active_since` da `public.tavern_settings` (assente o in errore = `null`) e con `resetScore` scrive `tamagotchi_state` e `tavern_score: 0` nello stesso `update` condizionato su `stateVersion`.
- [ ] **Step 4:** test del task e `npm run test:mobile` → PASS; `npx tsc --noEmit` pulito.
- [ ] **Step 5:** commit `TAV-03 Morte e resurrezione lato server`.

### Task 3: Database e notifica

**Files:**
- Create: `supabase/migrations/20261230130000_tavern_pg_death.sql`
- Modify: `src/lib/mobile/push.ts`, `src/lib/mobile/push-dispatch.ts`, `scripts/test-mobile-migrations.cjs`
- Test: `src/lib/mobile/__tests__/push.test.ts`, `scripts/test-mobile-migrations.cjs`

**Interfaces:**
- Consumes: campo JSON `dyingSince` e la regola `inizio = max(zero, accensione)`, `morte = inizio + 48h`.
- Produces: tabella `public.tavern_settings(id boolean PRIMARY KEY DEFAULT true CHECK (id), death_active_since timestamptz)` con una riga vuota, RLS attiva, leggibile solo da `service_role`; `kind = 'tamagotchi_dying'` con `character_id`, `source_id = <pg>:dying:<epoch di inizio>`.

- [ ] **Step 1: test che falliscono.**
  - `pushPayload` per `tamagotchi_dying`: corpo «Il tuo personaggio sta morendo. Corri in Taverna.», `data` con `characterId` e senza `stat`
  - `dispatchMobilePushes` salta il lavoro con `needs: false`
  - in PGlite: accensione vuota → nessun lavoro; accesa e barre a zero → un lavoro per dispositivo, non duplicato alla seconda chiamata; idoneo finché in fin di vita, non più dopo una cura o dopo `morte`; `authenticated` non legge né modifica `tavern_settings`
- [ ] **Step 2:** `npm run test:mobile` → FAIL.
- [ ] **Step 3:** la migrazione ridefinisce `claim_mobile_push_jobs` e `mobile_push_job_is_eligible` partendo da `20261205131000_mobile_tamagotchi_need_pushes.sql`, aggiunge il kind al vincolo e riusa `private.mobile_tamagotchi_care_stats()` per destinatari validi. Nello script aggiungere il suffisso `_tavern_pg_death.sql` all'elenco delle migrazioni.
- [ ] **Step 4:** `npm run test:mobile` → PASS.
- [ ] **Step 5:** commit `TAV-02 Notifica del PG in fin di vita`.

### Task 4: App

**Files:**
- Create: `mobile/src/components/player/TavernDeathPanel.tsx`
- Modify: `mobile/src/lib/tamagotchi-sync.ts`, `mobile/src/hooks/useCharacterTamagotchi.ts`, `mobile/src/screens/player/CharacterTamagotchiScreen.tsx`, `mobile/src/contexts/PushNotificationsContext.tsx`, `mobile/src/notifications/PushNotificationRouter.tsx`
- Test: `mobile/src/lib/__tests__/tamagotchi-sync.test.ts`

**Interfaces:**
- Consumes: `getTavernLife`, `deathActiveSince` dalle risposte.
- Produces: l'hook espone `life`, `deaths`, `bestScore`, `resurrect(): Promise<{ applied: boolean; message: string }>`.

- [ ] **Step 1: test che falliscono.** La copia locale salva `deathActiveSince`; senza rete, una cura su PG morto non cambia lo stato e non entra in coda; dopo una risposta con `bornAt`, le mutazioni in coda precedenti non vengono riapplicate in locale.
- [ ] **Step 2:** `npx tsx --test mobile/src/lib/__tests__/tamagotchi-sync.test.ts` → FAIL.
- [ ] **Step 3:** implementare sync e hook. La resurrezione richiede la rete e non va in coda.
- [ ] **Step 4:** interfaccia. In fin di vita: avviso con ore rimaste, cure attive. Morto: lapide al posto della scena, cure e guardaroba nascosti, pulsante «Compi il rito» con conferma «Perderai punteggio, trofei e oggetti sbloccati. L'aspetto resta.». Sempre: «Vita migliore» e «Morti», se `deaths > 0`. La notifica `tamagotchi_dying` viene accettata e apre la Taverna sul PG.
- [ ] **Step 5:** `npm run test:mobile` e `cd mobile && npm run type-check` → PASS. Provare nel simulatore iOS i tre stati con dati di prova.
- [ ] **Step 6:** commit `TAV-03 Lapide, conto alla rovescia e rito in Taverna`.

### Task 5: Documenti e rilascio

Ogni passo esterno richiede il sì di Alessandro.

- [ ] Aggiornare `docs/FUNZIONALITA.md` (`TAV-02`, `TAV-03`) e togliere «da implementare» in `PRODUCT.md`.
- [ ] Applicare la migrazione al database di prova `barber-dragons-test`, poi in produzione.
- [ ] Pubblicare server e nuova versione dell'app (include i «Bisogni del PG» attivi di base).
- [ ] Il server va pubblicato **prima** dell'accensione: quello vecchio invierebbe la nuova notifica come «sessione aggiornata». L'accensione si esegue dall'editor SQL di Supabase (`service_role` può solo leggere).
- [ ] Quando i giocatori l'hanno installata, accendere: `UPDATE public.tavern_settings SET death_active_since = now();`. Per spegnere, rimettere `NULL`.
