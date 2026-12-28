# Daggerheart Regia minima Implementation Plan

> Esecuzione: un subagente economico per task; la sessione principale rivede e riesegue le verifiche.

**Goal:** pagina Regia DH con Paura, conti, avversari, risorse del gruppo, proiezione e scheda giocatore aggiornata.

**Architecture:** riduttore puro `applySceneAction` in `src/lib/daggerheart/scene.ts`; uno stato per sessione in `dh_scene_states` scritto solo dal server con revisione; client e proiezione lo rileggono periodicamente.

**Spec:** `docs/superpowers/specs/2026-12-28-daggerheart-regia-minima-design.md`

## Global Constraints
- Lavorare in `.worktrees/riallineamento`, ramo `daggerheart-fase-b`. Commit per percorso, con `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`. Leggere `AGENTS.md`, `PRODUCT.md`, aggiornare `docs/FUNZIONALITA.md`.
- Deposito pubblico: nessun testo del manuale in file tracciati.
- Nessun push, deploy o database remoto. Non eseguire `npm run build` mentre il server di prova è acceso.
- Comportamento D&D invariato. Interfaccia in italiano. Parole: Paura, Speranza, Stress, PF, Armatura, Astuzia.

## Review Focus
1. Due finestre o doppio clic: revisione superata rifiutata, nessun doppio incremento (Task 2).
2. Titolo o valore di un conto privato nelle risposte di proiezione o giocatore: mai (Task 1, 2).
3. PG eliminato o modificato dopo l'apertura: la scena si apre comunque, i segni restano entro i nuovi massimi (Task 1).
4. Sessione chiusa o di un'altra campagna: nessuna scrittura (Task 2).
5. Rete assente durante un comando: errore visibile, lo stato mostrato torna quello del server (Task 3).

---

### Task 1: Regole della scena (sonnet)
**Files:** Create `src/lib/daggerheart/scene.ts`, `__tests__/scene.test.ts`.
**Produces:**
```ts
type Outcome = 'critical'|'success_hope'|'success_fear'|'failure_hope'|'failure_fear';
type Counter = { id; title; max; value; kind:'progress'|'consequence'; isPublic:boolean; effect };
type Adversary = { id; name; difficulty; major; severe; hpMax; hpMarked; stressMax; stressMarked; attack; notes };
type PcState = { hpMarked; stressMarked; armorMarked; hope; notes };
type SceneState = { opened:boolean; fear:number; showFear:boolean; present:string[]; pcs:Record<string,PcState>; counters:Counter[]; adversaries:Adversary[]; history: Omit<SceneState,'history'>[] };
type PcLimits = Record<string,{ hp; stress; armor; major; severe }>;
const sceneActionSchema /* zod, unione discriminata su type */; type SceneAction;
emptyScene(): SceneState
applySceneAction(state, action, limits: PcLimits): SceneState   // puro
previewOutcome(state, outcome, counterIds): { fear:number; counters:{id;title;from;to}[] }
damageToHp(amount, major, severe): 0|1|2|3
publicScene(state): { fear:number|null; counters:{title;value}[] }
```
Azioni: `open{present}` (Paura = numero presenti, max 12; Speranza 2); `fear{delta}`; `showFear{value}`; `counter.add|update|remove|tick{delta}`; `outcome{outcome,counterIds}`; `adversary.add|duplicate|update|remove`; `pc{characterId,field,delta}`; `pc.notes`; `damage{target:{pc}|{adversary},amount,useArmor}`; `undo`.
**Regole:** i conti scendono da `max` verso 0 e restano in [0,max]; tabella degli esiti della specifica; Paura in [0,12], Speranza in [0,6], segni in [0,massimo]. Danni ≤0 → 0; sotto Maggiore 1, sotto Grave 2, altrimenti 3; `useArmor` (solo PG) riduce di 1 e segna una casella, se libera. Stress forzato oltre il massimo: caselle disponibili e un solo PF. `history` al massimo 20; ogni azione che cambia qualcosa è annullabile, `undo` ripristina insieme conti, Paura e risorse.
- [ ] Test: `prova della campana` (presenti 4, conti 4 e 3, `success_fear` → Paura 5, valori 3 e 2; `publicScene` contiene solo il pubblico; `undo` ripristina), gli altri quattro esiti, soglie 7/8/15/16 con 8/16, armatura esaurita, stress forzato, limiti, adversari duplicati indipendenti, limiti ridotti. Fallimento, implementazione, PASS, commit.

### Task 2: Database e azioni (sonnet)
**Files:** Create `supabase/migrations/20261229150000_daggerheart_scene_states.sql`, `supabase/tests/daggerheart_scene.test.ts`, `src/app/campaigns/daggerheart-scene-actions.ts`, `src/lib/daggerheart/scene-access.ts` + test.
SQL: `dh_scene_states(session_id uuid primary key references sessions(id) on delete cascade, campaign_id uuid not null references campaigns(id) on delete cascade, revision int not null default 0, state jsonb not null, updated_at timestamptz not null default now())`; RLS senza policy, REVOKE da anon/authenticated, GRANT a service_role. Idempotente.
**Produces:**
```ts
getDhScene(campaignId, sessionId): Promise<CharResult<{ revision; state; readOnly; party:{id;name;limits;derived;choices}[] }>>   // GM/Admin
applyDhSceneAction(campaignId, sessionId, revision, action): Promise<CharResult<{revision;state}>>   // errore 'stale' se superata
getDhPublicScene(campaignId, sessionId): Promise<CharResult<{fear:number|null;counters:{title;value}[]}>>   // GM/Admin
getDhMyResources(characterId): Promise<CharResult<PcState & {limits} | null>>   // GM o giocatore assegnato; stato più recente che include il PG
```
Scrittura solo su sessione della campagna DH non chiusa. Aggiornamento con `.eq('revision', revision)`. Limiti calcolati dal server dai PG (`currentDerived`); segni riportati entro i massimi in lettura.
- [ ] Test PGlite (permessi, idempotenza) e funzioni pure; `tsc`, commit.

### Task 3: Pagina Regia (sonnet)
**Files:** Create `src/app/campaigns/[id]/regia-daggerheart/page.tsx`, `src/components/daggerheart/regia/*`; Modify tab GM di `src/app/campaigns/[id]/page.tsx` e le pagine `gm-screen`, `gm-screen-v2` per DH (elenco delle sessioni programmate con «Apri Regia»).
Pannelli secondo la specifica; apertura con conferma dei presenti; anteprima degli esiti prima di confermare; dopo ogni errore ricarica lo stato. Riusare `RegiaSheet` (immagini) e `GmAudioForgeSheet` (audio) così come sono; la proiezione deve ricevere `session`. Chiusura: azione esistente della sessione, senza PE. Usabile a 768 px.
- [ ] `tsc`, `npm run lint`, commit.

### Task 4: Proiezione e scheda giocatore (haiku)
**Files:** Create `src/components/daggerheart/projection-overlay.tsx`, `live-resources.tsx`; Modify `.../gm-only/regia-immagini/proiezione/page.tsx` (solo campagne DH con `session`; con `items` vuoto mostra solo il riquadro), `src/components/daggerheart/sheet.tsx`.
**Consumes:** `getDhPublicScene`, `getDhMyResources`. Rilettura ogni 3 secondi, solo a finestra visibile. Riquadro leggibile sopra un'immagine. Sulla scheda, sezione «In partita» in sola lettura, assente se non c'è uno stato. Un pulsante «Proietta Paura e conti» nella Regia spetta al Task 3.
- [ ] `tsc`, lint, commit.

### Task 5: Verifica (sessione principale)
- [ ] Suite, `tsc`; migrazione sul progetto di prova; prova della campana nel browser con proiezione; ricarica; chiusura senza PE; registro.
