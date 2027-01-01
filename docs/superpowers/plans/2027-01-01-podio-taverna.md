# Podio della Taverna Implementation Plan

> **For agentic workers:** implement only the task you are assigned. Do not commit, switch branch or touch files outside your task.

**Goal:** podium with live tamagotchi on the Tavern leaderboard, and a push to every user when a PG crosses a score milestone.

**Architecture:** a trigger on `campaign_characters.tavern_score` queues `tavern_milestone` jobs in the existing push queue. The leaderboard API adds the avatar data of the first three entries. The app polls it while open and draws the podium with the existing sprite engine.

**Tech Stack:** Next.js, Supabase/Postgres (PGlite in tests), Expo 58, React Native Animated, react-native-svg. No new dependencies.

**Spec:** docs/superpowers/specs/2027-01-01-podio-taverna-design.md

## Global Constraints

- Milestones: 10000, 25000, 50000, 100000, then every 50000.
- Push body: `{PG} di {Campagna} ha raggiunto {punti} punti in Taverna!`, points with it-IT grouping (`25.000`).
- Poll every 15000 ms while the modal is visible and the app is active.
- Italian UI copy, sentence case, no all-caps labels.

## Review Focus

- A PG resurrected from 0 crosses 10.000 again: no second alert.
- A PG with a null or malformed `tamagotchi_state`: the podium shows its class default look.
- An old server response without `avatar`: the podium still renders.
- A slow response for campaign A arriving after opening campaign B: ignored.
- A milestone tap by a user outside the campaign: no navigation, no campaign switch.

### Task 1: Milestone pushes and leaderboard API (server)

**Files:** create `supabase/migrations/20270101090000_tavern_milestone_pushes.sql`, `src/lib/mobile/tavern-leaderboard.ts`, `src/lib/mobile/__tests__/tavern-leaderboard.test.ts`; modify `src/lib/mobile/push.ts`, `src/lib/mobile/push-dispatch.ts`, `src/lib/mobile/__tests__/push.test.ts`, `src/app/api/mobile/campaigns/[id]/tavern-leaderboard/route.ts`, `scripts/test-mobile-migrations.cjs`.

**Produces:**
- job kind `tavern_milestone`; `mobile_push_jobs.details jsonb` = `{characterName, campaignName, milestone}`; `source_id` = `{characterId}:milestone:{milestone}`; push data `{kind, campaignId, sessionId, recipientId, characterId}`.
- `buildTavernLeaderboard(characters, memberIds: Set<string>, userId: string): { entries, myCharacterId }`. The first three entries carry `avatar: { characterClass, raceSlug, imageUrl, appearance }`, where `imageUrl` is `lowpoly_avatar_url ?? image_url` and `appearance` is `tamagotchi_state.appearance` if an object, else null. Nothing else of `tamagotchi_state` leaves the server.

- [ ] Write failing tests for payload, dispatch (sent with every category off, skipped when device or profile notifications are off), leaderboard ranking/ties/avatar privacy, and migration behaviour.
- [ ] Migration: kind constraint, `details`, `private.tavern_milestone_state(character_id PK, highest bigint)`, trigger, backfill after the trigger in the same file, claim order `(kind = 'tavern_milestone'), id`, eligibility branch. Start from the function bodies in `20261230130000_tavern_pg_death.sql`, the latest versions.
- [ ] Trigger only for `type = 'long'`, `concluded_at IS NULL`, assigned PG; fires when the highest milestone at the new score exceeds `highest`.
- [ ] Run `npx tsx --test src/lib/mobile/__tests__/*.test.ts` and `node scripts/test-mobile-migrations.cjs`: pass.

### Task 2: Podium and live leaderboard (app)

**Files:** create `mobile/src/lib/tavern-leaderboard.ts`, `mobile/src/lib/__tests__/tavern-leaderboard.test.ts`, `mobile/src/components/player/TavernPodium.tsx`; rewrite `mobile/src/components/player/TavernLeaderboardModal.tsx`.

**Produces:**
- `parseLeaderboardEntries(payload: unknown): LeaderboardEntry[]`, dropping invalid rows and normalising `avatar.appearance` with `normalizeTamagotchiAppearance`.
- `TavernPodium({ entries, myCharacterId })` with the first three entries in order.
- `TavernLeaderboardModal({ visible, campaignId, campaignName, myCharacterId: string | null, onRequestClose })`.

- [ ] Failing parser tests, then the parser.
- [ ] Podium scene ported from the approved preview; positions animated with `Animated` and the native driver, reduced motion respected.
- [ ] Modal: polling, foreground refresh, stale data kept on failure, pinned own row.
- [ ] `cd mobile && npx tsc --noEmit` passes.

### Task 3: Opening the leaderboard from the notification (app)

**Files:** modify `mobile/src/contexts/PushNotificationsContext.tsx`, `mobile/src/notifications/PushNotificationRouter.tsx`, `mobile/src/navigation/PlayerTabNavigator.tsx`, `mobile/src/screens/player/CharacterTamagotchiScreen.tsx`.

- [ ] Accept `tavern_milestone`. In the router, if the user is neither in `joinedCampaignIds` nor the campaign GM, consume the target and stop before any mode switch.
- [ ] Navigate to `CharacterTamagotchi` with `notificationLeaderboardCampaignId`.
- [ ] The screen keeps `leaderboardCampaignId: string | null` and renders the modal in every return branch, so a member without a PG sees it too.

### Task 4: Verification and docs (main session)

- [ ] `npm run test:mobile`, web and mobile type checks, visual check of the podium, diff review.
- [ ] Update `PRODUCT.md` and `docs/FUNZIONALITA.md` (`TAV-01`).
