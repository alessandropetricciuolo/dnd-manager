import {
  applyTamagotchiAction,
  ACTION_DELTAS,
  CARE_GAME_REWARD_BASE,
  CARE_GAME_REWARD_EXCELLENT,
  TAVERN_REWARD_THRESHOLD,
  applyTamagotchiAppearance,
  applyTamagotchiCareGameReward,
  applyTamagotchiDecay,
  applyTamagotchiDiceReward,
  applyTamagotchiInnkeeperTrophy,
  isTamagotchiCareStat,
  normalizeTamagotchiAppearance,
  normalizeTamagotchiState,
  recordAppliedMutation,
  resolveEffectiveMutationTimestamp,
  type TamagotchiAction,
  type TamagotchiAppearance,
  type TamagotchiCareStat,
  type TamagotchiMutationOutcomeRecord,
  type TamagotchiState,
} from './character-tamagotchi';
import { isValidAppearancePayload } from './tamagotchi-appearance';
import { evaluateTavernGameEvidence, readTavernGameEvidence, type TavernGameEvidence } from './tavern-game-evidence';

const VALID_ACTIONS = new Set<TamagotchiAction>(['feed', 'play', 'rest', 'clean', 'pet']);
const MAX_CAS_ATTEMPTS = 5;

export type ParsedTamagotchiPostBody =
  | { kind: 'action'; action: TamagotchiAction; mutationId?: string; occurredAt?: string }
  | { kind: 'care_game_reward'; stat: TamagotchiCareStat; excellent: boolean; evidence?: TavernGameEvidence; mutationId?: string; occurredAt?: string }
  | { kind: 'dice_reward'; won: boolean; mutationId?: string; occurredAt?: string }
  | { kind: 'innkeeper_trophy'; mutationId?: string; occurredAt?: string }
  | { kind: 'set_appearance'; appearance: TamagotchiAppearance | null; mutationId?: string; occurredAt?: string };

export function parseTamagotchiPostBody(body: unknown): ParsedTamagotchiPostBody | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const obj = body as Record<string, unknown>;

  let mutationId: string | undefined;
  if (obj.mutationId !== undefined && obj.mutationId !== null) {
    if (typeof obj.mutationId !== 'string') return null;
    const trimmed = obj.mutationId.trim();
    if (!trimmed || trimmed.length > 128) return null;
    mutationId = trimmed;
  }

  let occurredAt: string | undefined;
  if (obj.occurredAt !== undefined && obj.occurredAt !== null) {
    if (typeof obj.occurredAt !== 'string' || !Number.isFinite(Date.parse(obj.occurredAt))) {
      return null;
    }
    occurredAt = obj.occurredAt;
  }

  if (obj.kind === 'care_game_reward') {
    if (!isTamagotchiCareStat(obj.stat) || typeof obj.excellent !== 'boolean') {
      return null;
    }
    let evidence: TavernGameEvidence | undefined;
    let verifiedExcellent = obj.excellent;
    if (obj.evidence !== undefined) {
      const parsedEvidence = readTavernGameEvidence(obj.evidence);
      if (!parsedEvidence) return null;
      const evaluated = evaluateTavernGameEvidence(obj.stat, parsedEvidence);
      if (evaluated === null) return null;
      verifiedExcellent = evaluated;
      evidence = parsedEvidence;
    }
    return {
      kind: 'care_game_reward',
      stat: obj.stat,
      excellent: verifiedExcellent,
      ...(evidence ? { evidence } : {}),
      mutationId,
      occurredAt,
    };
  }

  if (obj.kind === 'innkeeper_trophy') {
    return { kind: 'innkeeper_trophy', mutationId, occurredAt };
  }

  if (obj.kind === 'set_appearance') {
    if (!('appearance' in obj) || !isValidAppearancePayload(obj.appearance)) {
      return null;
    }
    const normalized = normalizeTamagotchiAppearance(obj.appearance);
    return {
      kind: 'set_appearance',
      appearance: normalized ?? null,
      mutationId,
      occurredAt,
    };
  }

  if (obj.kind === 'dice_reward') {
    if (typeof obj.won !== 'boolean') return null;
    return { kind: 'dice_reward', won: obj.won, mutationId, occurredAt };
  }

  if (obj.kind !== undefined && obj.kind !== 'action') {
    return null;
  }

  // Default / legacy client payload: { action: 'feed' | ... }
  const action = obj.action;
  if (typeof action !== 'string' || !VALID_ACTIONS.has(action as TamagotchiAction)) {
    return null;
  }
  return { kind: 'action', action: action as TamagotchiAction, mutationId, occurredAt };
}

export function extractRawStateVersion(rawState: unknown): string | null {
  if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
    return null;
  }
  const version = (rawState as Record<string, unknown>).stateVersion;
  if (typeof version === 'number' && Number.isInteger(version) && version >= 0) {
    return String(version);
  }
  if (typeof version === 'string' && /^\d+$/.test(version)) {
    return version;
  }
  return null;
}

export interface TamagotchiCasStore {
  readRawState(): Promise<{ rawState: unknown; error?: string }>;
  compareAndSwap(
    expectedStateVersion: string | null,
    nextState: TamagotchiState,
    score?: {
      playerId: string;
      mutationId: string;
      points: number;
      source: 'action' | 'care_game_reward' | 'dice_reward';
    }
  ): Promise<{ swapped: boolean; duplicate?: boolean; tavernScore?: number; pointsAwarded?: number; error?: string }>;
}

export async function processTamagotchiPostMutation(params: {
  initialRawState: unknown;
  characterName: string;
  lowpolyAvatarUrl: string | null;
  parsed: ParsedTamagotchiPostBody;
  store: TamagotchiCasStore;
  playerId?: string;
  serverNowIso?: string;
}): Promise<
  | {
      status: 200;
      body: {
        state: TamagotchiState;
        canonicalState: TamagotchiState;
        applied: boolean;
        deduplicated: boolean;
        pointsAwarded: number;
        tavernScore: number;
        reward: { threshold: number; unlocked: boolean; decorationId: string };
        cooldownRemainingMs: number;
        message: string;
        lowpolyAvatarUrl: string | null;
        before?: number;
        after?: number;
        trophyUnlocked?: boolean;
      };
    }
  | { status: 409 | 500; body: { error: string } }
> {
  const serverNowIso = params.serverNowIso ?? new Date().toISOString();
  const rewardThreshold = TAVERN_REWARD_THRESHOLD;
  const reward = (score: number, previouslyUnlocked = false) => ({
    threshold: rewardThreshold,
    unlocked: previouslyUnlocked || score >= rewardThreshold,
    decorationId: 'tavern_copper_cup',
  });
  let rawState = params.initialRawState;

  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      const fresh = await params.store.readRawState();
      if (fresh.error) {
        return { status: 500, body: { error: 'database_error' } };
      }
      rawState = fresh.rawState;
    }

    const expectedVersion = extractRawStateVersion(rawState);
    const initialTime = rawState == null
      ? resolveEffectiveMutationTimestamp(null, params.parsed.occurredAt, serverNowIso)
      : serverNowIso;
    const current = normalizeTamagotchiState(rawState, initialTime);

    // Deduplicate already-processed mutationId (both applied=true and applied=false cooldown receipts)
    if (
      params.parsed.mutationId &&
      current.appliedMutationIds?.includes(params.parsed.mutationId)
    ) {
      const recorded = current.appliedMutationOutcomes?.[params.parsed.mutationId];
      return {
        status: 200,
        body: {
          state: applyTamagotchiDecay(current, serverNowIso),
          canonicalState: current,
          applied: recorded ? recorded.applied : true,
          deduplicated: true,
          pointsAwarded: recorded?.pointsAwarded ?? 0,
          tavernScore: current.tavernScore ?? 0,
          reward: reward(current.tavernScore ?? 0, current.tavernRewardUnlocked),
          cooldownRemainingMs: recorded?.cooldownRemainingMs ?? 0,
          message: recorded?.message ?? '',
          lowpolyAvatarUrl: params.lowpolyAvatarUrl,
          ...(recorded?.before !== undefined ? { before: recorded.before } : {}),
          ...(recorded?.after !== undefined ? { after: recorded.after } : {}),
          ...(recorded?.trophyUnlocked !== undefined ? { trophyUnlocked: recorded.trophyUnlocked } : {}),
        },
      };
    }

    const effectiveNowIso = resolveEffectiveMutationTimestamp(
      current,
      params.parsed.occurredAt,
      serverNowIso
    );

    const outcome: {
      state: TamagotchiState;
      applied: boolean;
      cooldownRemainingMs: number;
      message: string;
      before?: number;
      after?: number;
      trophyUnlocked?: boolean;
    } =
      params.parsed.kind === 'care_game_reward'
      ? applyTamagotchiCareGameReward(
            current,
            params.parsed.stat,
            params.parsed.excellent,
            params.characterName || 'Eroe',
            effectiveNowIso
          )
        : params.parsed.kind === 'innkeeper_trophy'
          ? applyTamagotchiInnkeeperTrophy(
              current,
              params.characterName || 'Eroe',
              effectiveNowIso
            )
          : params.parsed.kind === 'set_appearance'
            ? applyTamagotchiAppearance(
                current,
                params.parsed.appearance,
                params.characterName || 'Eroe',
                effectiveNowIso
              )
            : params.parsed.kind === 'dice_reward'
            ? applyTamagotchiDiceReward(
                current,
                params.parsed.won,
                params.characterName || 'Eroe',
                effectiveNowIso
              )
            : applyTamagotchiAction(
                current,
                params.parsed.action,
                params.characterName || 'Eroe',
                effectiveNowIso
              );

    const extraOutcomeFields = {
      ...(outcome.before !== undefined ? { before: outcome.before } : {}),
      ...(outcome.after !== undefined ? { after: outcome.after } : {}),
      ...(outcome.trophyUnlocked !== undefined ? { trophyUnlocked: outcome.trophyUnlocked } : {}),
    };

    let pointsAwarded = 0;
    let scoreSource: 'action' | 'care_game_reward' | 'dice_reward' | null = null;
    if (outcome.applied) {
      if (params.parsed.kind === 'action' && outcome.cooldownRemainingMs === 0) {
        const stat = { feed: 'hunger', rest: 'energy', clean: 'hygiene', play: 'happiness', pet: 'happiness' }[params.parsed.action] as keyof typeof ACTION_DELTAS.feed;
        pointsAwarded = ACTION_DELTAS[params.parsed.action][stat];
        scoreSource = 'action';
      } else if (
        params.parsed.kind === 'care_game_reward' &&
        params.parsed.evidence &&
        outcome.cooldownRemainingMs === 0
      ) {
        pointsAwarded = params.parsed.excellent ? CARE_GAME_REWARD_EXCELLENT : CARE_GAME_REWARD_BASE;
        scoreSource = 'care_game_reward';
      }
    }

    if (!outcome.applied) {
      // Legacy client without mutationId: no DB write needed on cooldown rejection
      if (!params.parsed.mutationId) {
        return {
          status: 200,
          body: {
            state: applyTamagotchiDecay(current, serverNowIso),
            canonicalState: current,
            applied: false,
            deduplicated: false,
            pointsAwarded: 0,
            tavernScore: current.tavernScore ?? 0,
            reward: reward(current.tavernScore ?? 0),
            cooldownRemainingMs: outcome.cooldownRemainingMs,
            message: outcome.message,
            lowpolyAvatarUrl: params.lowpolyAvatarUrl,
            ...extraOutcomeFields,
          },
        };
      }

      // New client with mutationId: persist applied=false receipt on un-decayed `current`
      // without promoting lastUpdatedAt or persisting simulated decay
      const rejectionRecord: TamagotchiMutationOutcomeRecord = {
        applied: false,
        message: outcome.message,
        cooldownRemainingMs: outcome.cooldownRemainingMs,
        ...extraOutcomeFields,
        pointsAwarded: 0,
      };
      const rejectionState = recordAppliedMutation(current, params.parsed.mutationId, rejectionRecord);

      const swapRes = await params.store.compareAndSwap(expectedVersion, rejectionState);
      if (swapRes.error) {
        return { status: 500, body: { error: 'database_error' } };
      }
      if (swapRes.swapped) {
        return {
          status: 200,
          body: {
            state: applyTamagotchiDecay(rejectionState, serverNowIso),
            canonicalState: rejectionState,
            applied: false,
            deduplicated: false,
            pointsAwarded: 0,
            tavernScore: rejectionState.tavernScore ?? 0,
            reward: reward(rejectionState.tavernScore ?? 0),
            cooldownRemainingMs: outcome.cooldownRemainingMs,
            message: outcome.message,
            lowpolyAvatarUrl: params.lowpolyAvatarUrl,
            ...extraOutcomeFields,
          },
        };
      }
      // CAS conflict: retry loop
      continue;
    }

    const confirmedPoints = params.parsed.mutationId && params.playerId ? pointsAwarded : 0;
    const appliedRecord: TamagotchiMutationOutcomeRecord = {
      applied: true,
      message: outcome.message,
      cooldownRemainingMs: outcome.cooldownRemainingMs,
      ...extraOutcomeFields,
      pointsAwarded: confirmedPoints,
    };
    const scoreBefore = current.tavernScore ?? 0;
    const stateWithScore: TamagotchiState = {
      ...outcome.state,
      tavernScore: scoreBefore + confirmedPoints,
      tavernRewardUnlocked: current.tavernRewardUnlocked || scoreBefore + confirmedPoints >= rewardThreshold,
    };
    const stateToPersist: TamagotchiState = params.parsed.mutationId
      ? recordAppliedMutation(stateWithScore, params.parsed.mutationId, appliedRecord)
      : {
          ...stateWithScore,
          stateVersion: (stateWithScore.stateVersion ?? 0) + 1,
        };

    const scoringSource = scoreSource && confirmedPoints > 0 ? scoreSource : undefined;
    const swapRes = await params.store.compareAndSwap(
      expectedVersion,
      stateToPersist,
      scoringSource && params.parsed.mutationId && params.playerId
        ? { playerId: params.playerId, mutationId: params.parsed.mutationId, points: confirmedPoints, source: scoringSource }
        : undefined
    );
    if (swapRes.error) {
      return { status: 500, body: { error: 'database_error' } };
    }
    if (swapRes.duplicate) {
      const fresh = await params.store.readRawState();
      if (fresh.error) return { status: 500, body: { error: 'database_error' } };
      const canonicalState = normalizeTamagotchiState(fresh.rawState, serverNowIso);
      const savedScore = swapRes.tavernScore ?? canonicalState.tavernScore ?? 0;
      canonicalState.tavernScore = savedScore;
      canonicalState.tavernRewardUnlocked = canonicalState.tavernRewardUnlocked || savedScore >= rewardThreshold;
      return {
        status: 200,
        body: {
          state: applyTamagotchiDecay(canonicalState, serverNowIso),
          canonicalState,
          applied: true,
          deduplicated: true,
          pointsAwarded: swapRes.pointsAwarded ?? 0,
          tavernScore: savedScore,
          reward: reward(savedScore, canonicalState.tavernRewardUnlocked),
          cooldownRemainingMs: outcome.cooldownRemainingMs,
          message: outcome.message,
          lowpolyAvatarUrl: params.lowpolyAvatarUrl,
          ...extraOutcomeFields,
        },
      };
    }
    if (swapRes.swapped) {
      const savedScore = swapRes.tavernScore ?? stateToPersist.tavernScore ?? scoreBefore;
      const canonicalState = {
        ...stateToPersist,
        tavernScore: savedScore,
        tavernRewardUnlocked: stateToPersist.tavernRewardUnlocked || savedScore >= rewardThreshold,
      };
      return {
        status: 200,
        body: {
          state: applyTamagotchiDecay(canonicalState, serverNowIso),
          canonicalState,
          applied: true,
          deduplicated: false,
          pointsAwarded: swapRes.pointsAwarded ?? confirmedPoints,
          tavernScore: savedScore,
          reward: reward(savedScore, canonicalState.tavernRewardUnlocked),
          cooldownRemainingMs: outcome.cooldownRemainingMs,
          message: outcome.message,
          lowpolyAvatarUrl: params.lowpolyAvatarUrl,
          ...extraOutcomeFields,
        },
      };
    }
    // CAS conflict: another concurrent writer updated tamagotchi_state; retry loop
  }

  return { status: 409, body: { error: 'conflict_retry' } };
}
