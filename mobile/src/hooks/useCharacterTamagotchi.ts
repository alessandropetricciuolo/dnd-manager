import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { supabase } from '../api/supabase';
import { useAuth } from '../contexts/AuthContext';
import {
  TamagotchiAction,
  TamagotchiAppearance,
  TamagotchiCareStat,
  TamagotchiState,
  applyTamagotchiDecay,
  createInitialTamagotchiState,
  deriveTamagotchiMood,
  getTamagotchiActionCooldownRemainingMs,
  getTamagotchiCareGameCooldownRemainingMs,
  normalizeTamagotchiAppearance,
  normalizeTamagotchiState,
} from '../lib/character-tamagotchi';
import {
  TamagotchiMutationPayload,
  TamagotchiStorageAdapter,
  TamagotchiPostResult,
  TamagotchiResurrectionTransport,
  classifyHttpStatus,
  enqueueAndFlushMutation,
  resurrectOnServer,
  syncTamagotchiState,
} from '../lib/tamagotchi-sync';
import { getTavernLife } from '../lib/tavern-life';
import type { TavernGameEvidence } from '../lib/tavern-game-evidence';

const secureStoreAdapter: TamagotchiStorageAdapter = {
  async getItem(key: string) {
    return SecureStore.getItemAsync(key);
  },
  async setItem(key: string, value: string) {
    await SecureStore.setItemAsync(key, value);
  },
  async deleteItem(key: string) {
    await SecureStore.deleteItemAsync(key);
  },
};

function createHttpTransport(expectedUserId: string): TamagotchiResurrectionTransport {
  const getBaseUrl = () =>
    (process.env.EXPO_PUBLIC_WEB_APP_URL || 'https://barberanddragons.com').replace(/\/$/, '');

  const getValidatedToken = async (): Promise<
    { ok: true; token: string } | { ok: false; errorKind: 'retryable' | 'auth_expired'; status: number; errorCode: string }
  > => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const session = sessionData.session;
      if (!session?.access_token) {
        return { ok: false, errorKind: 'retryable', status: 0, errorCode: 'no_token' };
      }
      if (session.user?.id !== expectedUserId) {
        return { ok: false, errorKind: 'auth_expired', status: 401, errorCode: 'session_user_mismatch' };
      }
      return { ok: true, token: session.access_token };
    } catch {
      return { ok: false, errorKind: 'retryable', status: 0, errorCode: 'session_error' };
    }
  };

  const transport: TamagotchiResurrectionTransport = {
    async getState(characterId) {
      const tokenRes = await getValidatedToken();
      if (!tokenRes.ok) {
        return tokenRes;
      }
      try {
        const res = await fetch(
          `${getBaseUrl()}/api/mobile/characters/${encodeURIComponent(characterId)}/tamagotchi`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${tokenRes.token}` },
          }
        );
        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          const errorCode = typeof payload?.error === 'string' ? payload.error : undefined;
          return {
            ok: false,
            errorKind: classifyHttpStatus(res.status, errorCode),
            status: res.status,
            errorCode,
          };
        }
        if (!payload?.state) {
          return { ok: false, errorKind: 'retryable', status: res.status, errorCode: 'invalid_payload' };
        }
        return {
          ok: true,
          state: normalizeTamagotchiState(payload.state),
          canonicalState: payload.canonicalState ? normalizeTamagotchiState(payload.canonicalState) : undefined,
          lowpolyAvatarUrl: payload.lowpolyAvatarUrl ?? null,
          deathActiveSince: typeof payload.deathActiveSince === 'string' ? payload.deathActiveSince : null,
          ...(typeof payload.serverNow === 'string' ? { serverNow: payload.serverNow } : {}),
        };
      } catch {
        return { ok: false, errorKind: 'retryable', status: 0, errorCode: 'network_error' };
      }
    },

    async postMutation(characterId, mutation) {
      const bodyPayload =
        mutation.payload.kind === 'care_game_reward'
          ? {
              kind: 'care_game_reward',
              stat: mutation.payload.stat,
              excellent: mutation.payload.excellent,
              ...(mutation.payload.evidence ? { evidence: mutation.payload.evidence } : {}),
              mutationId: mutation.mutationId,
              occurredAt: mutation.occurredAt,
            }
          : mutation.payload.kind === 'innkeeper_trophy'
            ? {
                kind: 'innkeeper_trophy',
                mutationId: mutation.mutationId,
                occurredAt: mutation.occurredAt,
              }
            : mutation.payload.kind === 'set_appearance'
              ? {
                  kind: 'set_appearance',
                  appearance: mutation.payload.appearance,
                  mutationId: mutation.mutationId,
                  occurredAt: mutation.occurredAt,
                }
              : mutation.payload.kind === 'dice_reward'
              ? {
                  kind: 'dice_reward',
                  won: mutation.payload.won,
                  mutationId: mutation.mutationId,
                  occurredAt: mutation.occurredAt,
                }
              : {
                  kind: 'action',
                  action: mutation.payload.action,
                  mutationId: mutation.mutationId,
                  occurredAt: mutation.occurredAt,
                };

      return post(characterId, bodyPayload);
    },

    async resurrect(characterId, mutationId) {
      return post(characterId, { kind: 'resurrect', mutationId });
    },
  };

  async function post(characterId: string, bodyPayload: object): Promise<TamagotchiPostResult> {
    const tokenRes = await getValidatedToken();
    if (!tokenRes.ok) {
      return tokenRes;
    }
    try {
      const res = await fetch(
        `${getBaseUrl()}/api/mobile/characters/${encodeURIComponent(characterId)}/tamagotchi`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenRes.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(bodyPayload),
        }
      );
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const errorCode = typeof payload?.error === 'string' ? payload.error : undefined;
        return {
          ok: false,
          errorKind: classifyHttpStatus(res.status, errorCode),
          status: res.status,
          errorCode,
        };
      }
      if (!payload?.state) {
        return { ok: false, errorKind: 'retryable', status: res.status, errorCode: 'invalid_payload' };
      }
      return {
        ok: true,
        state: normalizeTamagotchiState(payload.state),
        canonicalState: payload.canonicalState ? normalizeTamagotchiState(payload.canonicalState) : undefined,
        applied: Boolean(payload.applied),
        deduplicated: Boolean(payload.deduplicated),
        cooldownRemainingMs:
          typeof payload.cooldownRemainingMs === 'number' ? payload.cooldownRemainingMs : 0,
        message: typeof payload.message === 'string' ? payload.message : '',
        lowpolyAvatarUrl: payload.lowpolyAvatarUrl ?? null,
        ...(typeof payload.before === 'number' ? { before: payload.before } : {}),
        ...(typeof payload.after === 'number' ? { after: payload.after } : {}),
        ...(typeof payload.trophyUnlocked === 'boolean' ? { trophyUnlocked: payload.trophyUnlocked } : {}),
        ...(Number.isSafeInteger(payload.pointsAwarded) ? { pointsAwarded: payload.pointsAwarded } : {}),
        ...(Number.isSafeInteger(payload.tavernScore) ? { tavernScore: payload.tavernScore } : {}),
        ...(payload.deathActiveSince !== undefined ? { deathActiveSince: payload.deathActiveSince } : {}),
        ...(typeof payload.serverNow === 'string' ? { serverNow: payload.serverNow } : {}),
      };
    } catch {
      return { ok: false, errorKind: 'retryable', status: 0, errorCode: 'network_error' };
    }
  }

  return transport;
}

export function useCharacterTamagotchi(characterId: string | null, characterName: string, enabled: boolean) {
  const { user } = useAuth();
  // Canonical server state plus pending queue, without decay up to now.
  const [lifeState, setLifeState] = useState<TamagotchiState>(() => createInitialTamagotchiState());
  const [deathActiveSince, setDeathActiveSince] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [resurrecting, setResurrecting] = useState(false);
  const resurrectingRef = useRef(false);
  const [lowpolyAvatarUrl, setLowpolyAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [lastFeedback, setLastFeedback] = useState<string | null>(null);
  const [syncSource, setSyncSource] = useState<'server' | 'local'>('local');
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [tavernReward, setTavernReward] = useState<{ threshold: number; unlocked: boolean; decorationId: string } | null>(null);

  const scopeKey = `${user?.id ?? ''}::${characterId ?? ''}`;
  const activeScopeRef = useRef<string>(scopeKey);

  // Reset UI state when account or character changes so previous PG state never leaks
  useEffect(() => {
    activeScopeRef.current = scopeKey;
    setLifeState(createInitialTamagotchiState());
    setDeathActiveSince(null);
    setClockOffsetMs(0);
    setResurrecting(false);
    resurrectingRef.current = false;
    setLowpolyAvatarUrl(null);
    setLastFeedback(null);
    setSyncSource('local');
    setPendingCount(0);
    setTavernReward(null);
    setActionLoading(false);
  }, [scopeKey]);

  const loadState = useCallback(async () => {
    if (!enabled || !characterId || !user?.id) {
      setLoading(false);
      return;
    }

    const requestScope = `${user.id}::${characterId}`;
    setLoading(true);
    try {
      const result = await syncTamagotchiState({
        storage: secureStoreAdapter,
        transport: createHttpTransport(user.id),
        userId: user.id,
        characterId,
        characterName: characterName || 'Eroe',
      });

      if (activeScopeRef.current !== requestScope) return;

      setLifeState(result.lifeState);
      setDeathActiveSince(result.deathActiveSince);
      setClockOffsetMs(result.clockOffsetMs);
      setNow(Date.now());
      setLowpolyAvatarUrl(result.lowpolyAvatarUrl);
      setSyncSource(result.syncSource);
      setPendingCount(result.pendingCount);
      setTavernReward(result.reward ?? null);
      if (result.feedback) {
        setLastFeedback(result.feedback);
      }
    } catch {
      if (activeScopeRef.current === requestScope) {
        setSyncSource('local');
        setLastFeedback('Impossibile leggere i salvataggi della Taverna. Riprova.');
      }
    } finally {
      if (activeScopeRef.current === requestScope) {
        setLoading(false);
      }
    }
  }, [enabled, characterId, user?.id, characterName]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Replay pending queue & refresh when app returns to foreground
  useEffect(() => {
    if (!enabled || !characterId || !user?.id) return;
    let prevStatus: AppStateStatus = (AppState.currentState ?? 'active') as AppStateStatus;
    const subscription = AppState.addEventListener('change', (nextStatus) => {
      if (prevStatus !== 'active' && nextStatus === 'active') {
        void loadState();
      }
      prevStatus = nextStatus;
    });
    return () => {
      subscription.remove();
    };
  }, [enabled, characterId, user?.id, loadState]);

  // Periodic retry when offline mutations are queued
  useEffect(() => {
    if (!enabled || !characterId || !user?.id || pendingCount === 0) return;
    const retryTimer = setInterval(() => {
      void loadState();
    }, 30 * 1000);
    return () => clearInterval(retryTimer);
  }, [enabled, characterId, user?.id, pendingCount, loadState]);

  // Periodic decay refresh every 60s while screen is mounted
  useEffect(() => {
    if (!enabled || !characterId) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [enabled, characterId]);

  const executeMutation = useCallback(
    async (payload: TamagotchiMutationPayload) => {
      if (!enabled || !characterId || !user?.id || actionLoading) {
        return { applied: false, message: '' };
      }

      const requestScope = `${user.id}::${characterId}`;
      setActionLoading(true);
      try {
        const result = await enqueueAndFlushMutation({
          storage: secureStoreAdapter,
          transport: createHttpTransport(user.id),
          userId: user.id,
          characterId,
          characterName: characterName || 'Eroe',
          payload,
        });

        if (activeScopeRef.current !== requestScope) {
          return { applied: false, message: '' };
        }

        setLifeState(result.lifeState);
        setDeathActiveSince(result.deathActiveSince);
        setClockOffsetMs(result.clockOffsetMs);
        setNow(Date.now());
        setLowpolyAvatarUrl(result.lowpolyAvatarUrl);
        setSyncSource(result.syncSource);
        setPendingCount(result.pendingCount);
        setTavernReward(result.reward ?? null);
        setLastFeedback(payload.kind === 'action' && !result.queued && (result.pointsAwarded ?? 0) > 0
          ? `${result.message} · +${result.pointsAwarded} punti Taverna`
          : result.message || null);

        return {
          applied: result.applied,
          message: result.message,
          ...(result.before !== undefined ? { before: result.before } : {}),
          ...(result.after !== undefined ? { after: result.after } : {}),
          queued: result.queued ?? (result.applied && result.syncSource === 'local' && result.pendingCount > 0),
          ...(typeof result.pointsAwarded === 'number' ? { pointsAwarded: result.pointsAwarded } : {}),
          ...(typeof result.tavernScore === 'number' ? { tavernScore: result.tavernScore } : {}),
          trophyUnlocked:
            payload.kind === 'care_game_reward'
              ? Boolean(result.trophyUnlocked)
              : Boolean(result.projectedState.innkeeperTrophyUnlockedAt),
        };
      } catch {
        const message = 'Impossibile salvare l’azione in locale. Riprova.';
        if (activeScopeRef.current === requestScope) {
          setLastFeedback(message);
        }
        return { applied: false, message };
      } finally {
        if (activeScopeRef.current === requestScope) {
          setActionLoading(false);
        }
      }
    },
    [enabled, characterId, user?.id, actionLoading, characterName]
  );

  const performAction = useCallback(
    async (action: TamagotchiAction): Promise<{ applied: boolean; message: string }> => {
      return executeMutation({ kind: 'action', action });
    },
    [executeMutation]
  );

  const claimInnkeeperTrophy = useCallback(
    () => executeMutation({ kind: 'innkeeper_trophy' }),
    [executeMutation]
  );

  const saveAppearance = useCallback(
    (appearance: TamagotchiAppearance | null) =>
      executeMutation({
        kind: 'set_appearance',
        appearance: normalizeTamagotchiAppearance(appearance) ?? null,
      }),
    [executeMutation]
  );

  const completeCareGame = useCallback(
    (
      stat: TamagotchiCareStat,
      excellent: boolean,
      evidence?: TavernGameEvidence
    ): Promise<{
      applied: boolean;
      message: string;
      before?: number;
      after?: number;
      queued?: boolean;
      trophyUnlocked?: boolean;
      pointsAwarded?: number;
      tavernScore?: number;
    }> => executeMutation({ kind: 'care_game_reward', stat, excellent, evidence }),
    [executeMutation]
  );

  const resurrect = useCallback(async (): Promise<{ applied: boolean; message: string }> => {
    if (!enabled || !characterId || !user?.id || resurrectingRef.current) {
      return { applied: false, message: '' };
    }

    const requestScope = `${user.id}::${characterId}`;
    resurrectingRef.current = true;
    setResurrecting(true);
    try {
      const result = await resurrectOnServer({
        storage: secureStoreAdapter,
        transport: createHttpTransport(user.id),
        userId: user.id,
        characterId,
        characterName: characterName || 'Eroe',
      });
      if (activeScopeRef.current !== requestScope) {
        return { applied: false, message: '' };
      }
      setLifeState(result.lifeState);
      setDeathActiveSince(result.deathActiveSince);
      setClockOffsetMs(result.clockOffsetMs);
      setNow(Date.now());
      setLowpolyAvatarUrl(result.lowpolyAvatarUrl);
      setPendingCount(result.pendingCount);
      if (result.applied) setSyncSource('server');
      if (result.reward) setTavernReward(result.reward);
      setLastFeedback(result.message || null);
      return { applied: result.applied, message: result.message };
    } catch {
      const message = 'Il rito non è riuscito. Riprova.';
      if (activeScopeRef.current === requestScope) {
        setLastFeedback(message);
      }
      return { applied: false, message };
    } finally {
      if (activeScopeRef.current === requestScope) {
        resurrectingRef.current = false;
        setResurrecting(false);
      }
    }
  }, [enabled, characterId, user?.id, characterName]);

  // Decayed on read, always from the canonical state, so rounding never accumulates.
  const nowMs = now + clockOffsetMs;
  const nowIso = new Date(nowMs).toISOString();
  const state = useMemo(() => applyTamagotchiDecay(lifeState, nowIso), [lifeState, nowIso]);
  const life = useMemo(
    () => getTavernLife(lifeState, deathActiveSince, nowIso),
    [lifeState, deathActiveSince, nowIso]
  );

  const moodInfo = useMemo(() => deriveTamagotchiMood(state), [state]);

  const getCooldownMinutes = useCallback(
    (action: TamagotchiAction) => {
      const rem = getTamagotchiActionCooldownRemainingMs(state, action, nowIso);
      return rem > 0 ? Math.ceil(rem / 60000) : 0;
    },
    [state, nowIso]
  );

  const getCareGameCooldownMinutes = useCallback(
    (stat: TamagotchiCareStat) => {
      const rem = getTamagotchiCareGameCooldownRemainingMs(state, stat, nowIso);
      return rem > 0 ? Math.ceil(rem / 60000) : 0;
    },
    [state, nowIso]
  );

  return {
    state,
    life,
    nowMs,
    deaths: lifeState.deaths ?? 0,
    bestScore: lifeState.bestScore ?? 0,
    resurrect,
    resurrecting,
    tavernReward,
    moodInfo,
    lowpolyAvatarUrl,
    loading,
    actionLoading,
    lastFeedback,
    syncSource,
    pendingCount,
    refresh: loadState,
    performAction,
    claimInnkeeperTrophy,
    saveAppearance,
    completeCareGame,
    getCooldownMinutes,
    getCareGameCooldownMinutes,
  };
}
