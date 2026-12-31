import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../api/supabase';
import {
  fetchMobileCampaignManagement,
  fetchMobileSessionSignups,
  postMobileCampaignManageAction,
  postMobileSessionSignupAction,
} from '../api/campaignManage';
import { useAuth } from './AuthContext';
import { useCampaign } from './CampaignContext';
import {
  Campaign,
  Session,
  Character,
  CreateSessionInput,
  UpdateSessionInput,
  SessionSignupDetail,
  SessionSignupStatus,
  MobileCampaignManageSnapshot,
} from '../types';

export interface GmCampaignCandidate {
  playerId: string;
  name: string;
  avatarUrl: string | null;
  characterName?: string;
  characterClass?: string;
  characterLevel?: number;
}

export interface UpdateCampaignSettingsInput {
  conclude?: boolean;
  name?: string;
  description?: string | null;
  isPublic?: boolean;
  longRegistrationsOpen?: boolean;
  playerPrimer?: string | null;
}

export interface GmCampaignContextType {
  campaigns: Campaign[];
  activeCampaign: Campaign | null;
  sessions: Session[];
  allGuildSessions: Session[];
  activeSession: Session | null;
  characters: Character[];
  managementSnapshot: MobileCampaignManageSnapshot | null;
  isLoadingManagement: boolean;
  managementError: string | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  selectCampaign: (campaignId: string) => Promise<void>;
  selectSession: (sessionId: string) => void;
  refreshCampaigns: () => Promise<void>;
  refreshSessionData: () => Promise<void>;
  refreshManagement: () => Promise<void>;
  updateCharacterHp: (characterId: string, nextHp: number) => Promise<boolean>;
  updateCharacterXp: (characterId: string, newTotalXp: number) => Promise<boolean>;
  // Session Creation & Management
  createSession: (
    data: CreateSessionInput,
  ) => Promise<{ success: boolean; session?: Session; message?: string; error?: string }>;
  updateSession: (
    sessionId: string,
    data: UpdateSessionInput,
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  deleteSession: (sessionId: string) => Promise<{ success: boolean; error?: string }>;
  // Signups Management
  fetchSessionSignups: (sessionId: string, explicitCampaignId?: string | null) => Promise<SessionSignupDetail[]>;
  updateSignupStatus: (
    signupId: string,
    status: SessionSignupStatus,
    sessionId?: string,
    explicitCampaignId?: string | null,
  ) => Promise<{ success: boolean; error?: string }>;
  removeSignup: (
    signupId: string,
    sessionId?: string,
    explicitCampaignId?: string | null,
  ) => Promise<{ success: boolean; error?: string }>;
  addPlayerToSession: (
    sessionId: string,
    playerId: string,
    explicitCampaignId?: string | null,
  ) => Promise<{ success: boolean; error?: string }>;
  fetchCampaignCandidates: (
    sessionId: string,
    explicitCampaignId?: string | null,
  ) => Promise<GmCampaignCandidate[]>;
  // Campaign Roster, Parties, Characters & Settings Management
  addCampaignMember: (
    playerId: string,
    partyId?: string | null,
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  removeCampaignMember: (
    playerId: string,
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  assignMemberParty: (
    playerId: string,
    partyId: string | null,
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  createParty: (
    name: string,
    color?: string | null,
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  deleteParty: (
    partyId: string,
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  assignCharacterToPlayer: (
    characterId: string,
    playerId: string | null,
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  updateCampaignSettings: (
    patch: UpdateCampaignSettingsInput,
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
}

const GmCampaignContext = createContext<GmCampaignContextType | undefined>(undefined);

export const GmCampaignProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, reviewCampaignId } = useAuth();
  const {
    campaigns,
    activeCampaign,
    selectCampaign: selectGlobalCampaign,
    refreshCampaigns: refreshGlobalCampaigns,
  } = useCampaign();

  const [sessions, setSessions] = useState<Session[]>([]);
  const [allGuildSessions, setAllGuildSessions] = useState<Session[]>([]);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [managementSnapshot, setManagementSnapshot] = useState<MobileCampaignManageSnapshot | null>(null);
  const [isLoadingManagement, setIsLoadingManagement] = useState<boolean>(false);
  const [managementError, setManagementError] = useState<string | null>(null);
  const [demoSignupsMap, setDemoSignupsMap] = useState<Record<string, SessionSignupDetail[]>>({});
  const [signupSessionMap, setSignupSessionMap] = useState<Record<string, { sessionId: string; campaignId: string }>>({});
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error] = useState<string | null>(null);

  const resolveSessionCampaignId = useCallback(
    (sessionId?: string | null, explicitCampaignId?: string | null): string | null => {
      if (explicitCampaignId) return explicitCampaignId;
      if (sessionId) {
        const inActive = sessions.find((s) => s.id === sessionId);
        if (inActive?.campaign_id) return inActive.campaign_id;
        const inGuild = allGuildSessions.find((s) => s.id === sessionId);
        if (inGuild?.campaign_id) return inGuild.campaign_id;
      }
      return activeCampaign?.id ?? null;
    },
    [sessions, allGuildSessions, activeCampaign?.id],
  );

  // Load ALL guild sessions across all campaigns (for calendar & overview)
  const loadAllGuildSessions = useCallback(async () => {
    try {
      const query = supabase
        .from('sessions')
        .select('*, campaigns(id, name, image_url, type), campaign_parties(name, color), session_signups(id, player_id, status)')
        .order('scheduled_at', { ascending: true });
      if (reviewCampaignId) query.eq('campaign_id', reviewCampaignId);
      const { data, error: err } = await query;

      if (err) {
        console.warn('[GmCampaignContext] allGuildSessions error:', err.message);
      } else if (data) {
        setAllGuildSessions(data as Session[]);
      }
    } catch (e) {
      console.warn('[GmCampaignContext] loadAllGuildSessions catch:', e);
    }
  }, [reviewCampaignId]);

  useEffect(() => {
    void loadAllGuildSessions();
  }, [loadAllGuildSessions]);

  const loadManagementSnapshot = useCallback(
    async (campaignId: string) => {
      if (reviewCampaignId && campaignId !== reviewCampaignId) return;
      if (campaignId.startsWith('demo-')) {
        setManagementSnapshot(null);
        setManagementError(null);
        return;
      }
      setIsLoadingManagement(true);
      setManagementError(null);
      try {
        const snap = await fetchMobileCampaignManagement(campaignId);
        setManagementSnapshot(snap);
      } catch (err: any) {
        console.warn('[GmCampaignContext] loadManagementSnapshot error:', err?.message);
        setManagementError(err?.message || 'Impossibile caricare i dati gestionali della campagna.');
      } finally {
        setIsLoadingManagement(false);
      }
    },
    [reviewCampaignId],
  );

  // Load Sessions and Characters for the active campaign
  const loadCampaignDetails = useCallback(
    async (campaignId: string) => {
      if (reviewCampaignId && campaignId !== reviewCampaignId) return;
      try {
        if (campaignId.startsWith('demo-')) {
          setSessions([]);
          setActiveSession(null);
          setCharacters([]);
          setManagementSnapshot(null);
          return;
        }

        const [sessRes, charRes] = await Promise.all([
          supabase
            .from('sessions')
            .select(
              '*, campaigns(id, name, image_url, type), campaign_parties(name, color), session_signups(id, player_id, status)',
            )
            .eq('campaign_id', campaignId)
            .order('scheduled_at', { ascending: false }),
          supabase
            .from('campaign_characters')
            .select('*')
            .eq('campaign_id', campaignId)
            .order('name', { ascending: true }),
          loadManagementSnapshot(campaignId),
        ]);

        if (sessRes.error) {
          console.warn('[GmCampaignContext] sessions error:', sessRes.error.message);
        }
        const loadedSessions: Session[] = (sessRes.data as Session[]) || [];
        setSessions(loadedSessions);

        setActiveSession((prev) => {
          if (prev && loadedSessions.some((s) => s.id === prev.id)) {
            return loadedSessions.find((s) => s.id === prev.id) || null;
          }
          const scheduledSessions = loadedSessions.filter((s) => s.status === 'scheduled');
          return scheduledSessions.length > 0
            ? scheduledSessions[scheduledSessions.length - 1]
            : loadedSessions[0] || null;
        });

        if (charRes.error) {
          console.warn('[GmCampaignContext] characters error:', charRes.error.message);
        }
        setCharacters((charRes.data as Character[]) || []);
      } catch (err: any) {
        console.warn('[GmCampaignContext] loadCampaignDetails catch:', err);
      }
    },
    [reviewCampaignId, loadManagementSnapshot],
  );

  // When activeCampaign changes, reload sessions, characters, and management snapshot
  useEffect(() => {
    if (activeCampaign?.id) {
      setIsLoading(true);
      loadCampaignDetails(activeCampaign.id).finally(() => {
        setIsLoading(false);
      });
    } else {
      setCharacters([]);
      setSessions([]);
      setActiveSession(null);
      setManagementSnapshot(null);
    }
  }, [activeCampaign?.id, loadCampaignDetails]);

  const selectCampaign = useCallback(
    async (campaignId: string) => {
      await selectGlobalCampaign(campaignId);
      await loadCampaignDetails(campaignId);
    },
    [selectGlobalCampaign, loadCampaignDetails],
  );

  const selectSession = useCallback(
    (sessionId: string) => {
      const target = sessions.find((s) => s.id === sessionId);
      if (target) {
        setActiveSession(target);
      }
    },
    [sessions],
  );

  const refreshManagement = useCallback(async () => {
    if (activeCampaign?.id) {
      await loadManagementSnapshot(activeCampaign.id);
    }
  }, [activeCampaign?.id, loadManagementSnapshot]);

  const refreshSessionData = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([
      activeCampaign ? loadCampaignDetails(activeCampaign.id) : Promise.resolve(),
      loadAllGuildSessions(),
    ]);
    setIsRefreshing(false);
  }, [activeCampaign, loadCampaignDetails, loadAllGuildSessions]);

  // Save character HP through the revision-checked mobile endpoint before updating local UI.
  const updateCharacterHp = useCallback(
    async (characterId: string, nextHp: number): Promise<boolean> => {
      const clamped = Math.max(0, nextHp);

      if (characterId.startsWith('char-')) {
        setCharacters((prev) =>
          prev.map((c) => (c.id === characterId ? { ...c, hit_points: clamped } : c)),
        );
        return true;
      }

      try {
        const current = characters.find((character) => character.id === characterId);
        if (!current?.updated_at) return false;
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) return false;

        const baseUrl = (
          process.env.EXPO_PUBLIC_WEB_APP_URL || 'https://barberanddragons.com'
        ).replace(/\/$/, '');
        const response = await fetch(
          `${baseUrl}/api/mobile/characters/${encodeURIComponent(characterId)}/state`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              expectedUpdatedAt: current.updated_at,
              operation: { type: 'hp', hitPoints: clamped },
            }),
            signal: AbortSignal.timeout(15000),
          },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.character) {
          console.warn(
            '[GmCampaignContext] updateCharacterHp rejected:',
            response.status,
            payload.error,
          );
          return false;
        }

        setCharacters((prev) =>
          prev.map((character) =>
            character.id === characterId ? { ...character, ...payload.character } : character,
          ),
        );
        return true;
      } catch (e) {
        console.warn('[GmCampaignContext] updateCharacterHp exception:', e);
        return false;
      }
    },
    [characters],
  );

  const updateCharacterXp = useCallback(
    async (characterId: string, newTotalXp: number): Promise<boolean> => {
      const clamped = Math.max(0, Math.floor(newTotalXp));
      setCharacters((prev) =>
        prev.map((c) => (c.id === characterId ? { ...c, current_xp: clamped } : c)),
      );
      if (characterId.startsWith('char-')) return true;
      try {
        const { error: updErr } = await supabase
          .from('campaign_characters')
          .update({ current_xp: clamped })
          .eq('id', characterId);
        if (updErr) {
          console.warn('[GmCampaignContext] updateCharacterXp error:', updErr.message);
          return false;
        }
        return true;
      } catch (e) {
        console.warn('[GmCampaignContext] updateCharacterXp exception:', e);
        return false;
      }
    },
    [],
  );

  // 1. Create a session (via mobile management endpoint with automatic party enrollment)
  const createSession = useCallback(
    async (
      input: CreateSessionInput,
    ): Promise<{ success: boolean; session?: Session; message?: string; error?: string }> => {
      try {
        if (!input.campaign_id) {
          return { success: false, error: 'ID campagna mancante.' };
        }

        const resolvedNotes = input.notes ?? input.location ?? null;

        if (input.campaign_id.startsWith('demo-')) {
          const newSession: Session = {
            id: `demo-session-${Date.now()}`,
            campaign_id: input.campaign_id,
            title: null,
            scheduled_at: input.scheduled_at,
            status: 'scheduled',
            max_players: input.max_players || 6,
            notes: resolvedNotes,
            location: null,
            dm_id: input.dm_id || user?.id || 'gm-demo-user',
            party_id: input.party_id || null,
            chapter_title: input.chapter_title || null,
            session_summary: null,
            gm_private_notes: input.gm_private_notes || null,
            is_pre_closed: false,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };

          setSessions((prev) => [newSession, ...prev]);
          setActiveSession(newSession);
          setDemoSignupsMap((prev) => ({ ...prev, [newSession.id]: [] }));
          return { success: true, session: newSession, message: 'Sessione creata!' };
        }

        const res = await postMobileCampaignManageAction<{
          ok: boolean;
          session: Session;
          message?: string;
        }>(input.campaign_id, {
          action: 'create_session',
          title: null,
          date: input.date,
          time: input.time,
          scheduled_at: input.scheduled_at,
          max_players: input.max_players || 6,
          location: null,
          notes: resolvedNotes,
          gm_private_notes: input.gm_private_notes ?? null,
          dm_id: input.dm_id ?? user?.id ?? null,
          party_id: input.party_id ?? null,
          chapter_title: input.chapter_title ?? null,
        });

        const created = res.session;
        setSessions((prev) => [created, ...prev]);
        setActiveSession(created);
        void loadAllGuildSessions();
        return { success: true, session: created, message: res.message };
      } catch (err: any) {
        console.error('[GmCampaignContext] createSession error:', err);
        return { success: false, error: err?.message || 'Errore durante la creazione della sessione.' };
      }
    },
    [user?.id, loadAllGuildSessions],
  );

  // 2. Update an existing session
  const updateSession = useCallback(
    async (
      sessionId: string,
      input: UpdateSessionInput,
    ): Promise<{ success: boolean; message?: string; error?: string }> => {
      try {
        if (sessionId.startsWith('demo-')) {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === sessionId ? { ...s, ...input, updated_at: new Date().toISOString() } : s,
            ),
          );
          return { success: true };
        }

        const cid = resolveSessionCampaignId(sessionId);
        if (!cid) {
          return { success: false, error: 'Campagna della sessione non trovata.' };
        }

        const res = await postMobileCampaignManageAction<{
          ok: boolean;
          session?: Session;
          message?: string;
        }>(cid, {
          action: 'update_session',
          sessionId,
          ...input,
        });

        setSessions((prev) =>
          prev.map((s) =>
            s.id === sessionId
              ? { ...s, ...(res.session || input), updated_at: new Date().toISOString() }
              : s,
          ),
        );
        if (activeSession?.id === sessionId) {
          setActiveSession((prev) =>
            prev
              ? { ...prev, ...(res.session || input), updated_at: new Date().toISOString() }
              : null,
          );
        }
        void loadAllGuildSessions();
        return { success: true, message: res.message };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile aggiornare la sessione.' };
      }
    },
    [activeSession?.id, resolveSessionCampaignId, loadAllGuildSessions],
  );

  // 3. Delete a session
  const deleteSession = useCallback(
    async (sessionId: string): Promise<{ success: boolean; error?: string }> => {
      try {
        if (sessionId.startsWith('demo-')) {
          setSessions((prev) => prev.filter((s) => s.id !== sessionId));
          setDemoSignupsMap((prev) => {
            const copy = { ...prev };
            delete copy[sessionId];
            return copy;
          });
          return { success: true };
        }

        const cid = resolveSessionCampaignId(sessionId);
        if (!cid) {
          return { success: false, error: 'Campagna della sessione non trovata.' };
        }

        await postMobileCampaignManageAction(cid, {
          action: 'delete_session',
          sessionId,
        });

        setSessions((prev) => {
          const next = prev.filter((s) => s.id !== sessionId);
          if (activeSession?.id === sessionId) {
            setActiveSession(next[0] || null);
          }
          return next;
        });
        void loadAllGuildSessions();
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile eliminare la sessione.' };
      }
    },
    [activeSession?.id, resolveSessionCampaignId, loadAllGuildSessions],
  );

  // 4. Fetch signups for a session (server-resolved real names + campaign character matching)
  const fetchSessionSignups = useCallback(
    async (sessionId: string, explicitCampaignId?: string | null): Promise<SessionSignupDetail[]> => {
      if (sessionId.startsWith('demo-')) {
        return demoSignupsMap[sessionId] || [];
      }

      const cid = resolveSessionCampaignId(sessionId, explicitCampaignId);
      if (!cid) return [];

      try {
        const res = await fetchMobileSessionSignups(cid, sessionId);

        let charsList = characters;
        if (cid !== activeCampaign?.id) {
          const { data: extChars } = await supabase
            .from('campaign_characters')
            .select('*')
            .eq('campaign_id', cid);
          charsList = (extChars as Character[]) || [];
        }

        const charByPlayerId = new Map<string, Character>();
        for (const c of charsList) {
          if (c.assigned_to) charByPlayerId.set(c.assigned_to, c);
        }

        const mappedIds: Record<string, { sessionId: string; campaignId: string }> = {};
        const enriched: SessionSignupDetail[] = (res.signups || []).map((su) => {
          mappedIds[su.id] = { sessionId, campaignId: cid };
          const char = charByPlayerId.get(su.player_id);
          return {
            ...su,
            character: char
              ? {
                  id: char.id,
                  name: char.name,
                  level: char.level || 1,
                  character_class: char.character_class,
                  class_subclass: char.class_subclass,
                  image_url: char.image_url,
                  armor_class: char.armor_class,
                  hit_points: char.hit_points,
                }
              : null,
          };
        });

        setSignupSessionMap((prev) => ({ ...prev, ...mappedIds }));
        return enriched;
      } catch (e) {
        console.warn('[GmCampaignContext] fetchSessionSignups error:', e);
        return [];
      }
    },
    [characters, activeCampaign?.id, demoSignupsMap, resolveSessionCampaignId],
  );

  // 5. Update signup status
  const updateSignupStatus = useCallback(
    async (
      signupId: string,
      status: SessionSignupStatus,
      sessionId?: string,
      explicitCampaignId?: string | null,
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        if (signupId.startsWith('su-demo-') || signupId.startsWith('su-local-')) {
          setDemoSignupsMap((prev) => {
            const updated: Record<string, SessionSignupDetail[]> = {};
            for (const [sId, list] of Object.entries(prev)) {
              updated[sId] = list.map((su) => (su.id === signupId ? { ...su, status } : su));
            }
            return updated;
          });
          return { success: true };
        }

        const cached = signupSessionMap[signupId];
        const effSessionId = sessionId || cached?.sessionId || activeSession?.id;
        const effCampaignId = resolveSessionCampaignId(
          effSessionId,
          explicitCampaignId || cached?.campaignId,
        );

        if (!effSessionId || !effCampaignId) {
          return { success: false, error: 'Contesto sessione mancante.' };
        }

        await postMobileSessionSignupAction(effCampaignId, effSessionId, {
          action: 'update_status',
          signupId,
          status,
        });
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Errore nell’aggiornamento dello stato.' };
      }
    },
    [signupSessionMap, activeSession?.id, resolveSessionCampaignId],
  );

  // 6. Remove a signup
  const removeSignup = useCallback(
    async (
      signupId: string,
      sessionId?: string,
      explicitCampaignId?: string | null,
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        if (signupId.startsWith('su-demo-') || signupId.startsWith('su-local-')) {
          setDemoSignupsMap((prev) => {
            const updated: Record<string, SessionSignupDetail[]> = {};
            for (const [sId, list] of Object.entries(prev)) {
              updated[sId] = list.filter((su) => su.id !== signupId);
            }
            return updated;
          });
          return { success: true };
        }

        const cached = signupSessionMap[signupId];
        const effSessionId = sessionId || cached?.sessionId || activeSession?.id;
        const effCampaignId = resolveSessionCampaignId(
          effSessionId,
          explicitCampaignId || cached?.campaignId,
        );

        if (!effSessionId || !effCampaignId) {
          return { success: false, error: 'Contesto sessione mancante.' };
        }

        await postMobileSessionSignupAction(effCampaignId, effSessionId, {
          action: 'remove_signup',
          signupId,
        });
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile rimuovere l’iscritto.' };
      }
    },
    [signupSessionMap, activeSession?.id, resolveSessionCampaignId],
  );

  // 7. Add player to session directly as approved
  const addPlayerToSession = useCallback(
    async (
      sessionId: string,
      playerId: string,
      explicitCampaignId?: string | null,
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        if (sessionId.startsWith('demo-')) {
          const char = characters.find((c) => c.assigned_to === playerId);
          const newSignup: SessionSignupDetail = {
            id: `su-local-${Date.now()}`,
            session_id: sessionId,
            player_id: playerId,
            status: 'approved',
            signed_up_at: new Date().toISOString(),
            playerProfile: {
              id: playerId,
              display_name: char?.name || 'Giocatore Aggiunto',
              nickname: null,
              avatar_url: null,
            },
            character: char
              ? {
                  id: char.id,
                  name: char.name,
                  level: char.level || 1,
                  character_class: char.character_class,
                  class_subclass: char.class_subclass,
                  image_url: char.image_url,
                  armor_class: char.armor_class,
                  hit_points: char.hit_points,
                }
              : null,
          };
          setDemoSignupsMap((prev) => ({
            ...prev,
            [sessionId]: [...(prev[sessionId] || []), newSignup],
          }));
          return { success: true };
        }

        const cid = resolveSessionCampaignId(sessionId, explicitCampaignId);
        if (!cid) {
          return { success: false, error: 'Campagna della sessione non trovata.' };
        }

        await postMobileSessionSignupAction(cid, sessionId, {
          action: 'add_signup',
          playerId,
        });
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile aggiungere il giocatore.' };
      }
    },
    [characters, resolveSessionCampaignId],
  );

  // 8. Fetch campaign candidates for manual addition (server-resolved real members/players)
  const fetchCampaignCandidates = useCallback(
    async (sessionId: string, explicitCampaignId?: string | null): Promise<GmCampaignCandidate[]> => {
      if (sessionId.startsWith('demo-')) {
        const currentSignups = demoSignupsMap[sessionId] || [];
        const existingPlayerIds = new Set(currentSignups.map((su) => su.player_id));
        return characters
          .filter((c) => c.assigned_to && !existingPlayerIds.has(c.assigned_to))
          .map((c) => ({
            playerId: c.assigned_to!,
            name: c.name,
            avatarUrl: c.image_url || null,
            characterName: c.name,
            characterClass: c.character_class || undefined,
            characterLevel: c.level || undefined,
          }));
      }

      const cid = resolveSessionCampaignId(sessionId, explicitCampaignId);
      if (!cid) return [];

      try {
        const res = await fetchMobileSessionSignups(cid, sessionId);
        let charsList = characters;
        if (cid !== activeCampaign?.id) {
          const { data: extChars } = await supabase
            .from('campaign_characters')
            .select('*')
            .eq('campaign_id', cid);
          charsList = (extChars as Character[]) || [];
        }

        const charByPlayerId = new Map<string, Character>();
        for (const c of charsList) {
          if (c.assigned_to) charByPlayerId.set(c.assigned_to, c);
        }

        return (res.candidates || []).map((cand) => {
          const char = charByPlayerId.get(cand.playerId);
          return {
            playerId: cand.playerId,
            name: cand.name,
            avatarUrl: char?.image_url || cand.avatarUrl || null,
            characterName: char?.name,
            characterClass: char?.character_class || undefined,
            characterLevel: char?.level || undefined,
          };
        });
      } catch (e) {
        console.warn('[GmCampaignContext] fetchCampaignCandidates error:', e);
        return [];
      }
    },
    [characters, activeCampaign?.id, demoSignupsMap, resolveSessionCampaignId],
  );

  // 9. Campaign Roster, Parties, Character Assignment & Settings
  const addCampaignMember = useCallback(
    async (playerId: string, partyId?: string | null) => {
      if (!activeCampaign?.id) return { success: false, error: 'Nessuna campagna selezionata.' };
      try {
        const res = await postMobileCampaignManageAction<{ ok: boolean; message?: string }>(
          activeCampaign.id,
          { action: 'add_member', playerId, partyId: partyId ?? null },
        );
        await loadManagementSnapshot(activeCampaign.id);
        return { success: true, message: res.message };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile aggiungere il membro.' };
      }
    },
    [activeCampaign?.id, loadManagementSnapshot],
  );

  const removeCampaignMember = useCallback(
    async (playerId: string) => {
      if (!activeCampaign?.id) return { success: false, error: 'Nessuna campagna selezionata.' };
      try {
        const res = await postMobileCampaignManageAction<{ ok: boolean; message?: string }>(
          activeCampaign.id,
          { action: 'remove_member', playerId },
        );
        await loadManagementSnapshot(activeCampaign.id);
        return { success: true, message: res.message };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile rimuovere il membro.' };
      }
    },
    [activeCampaign?.id, loadManagementSnapshot],
  );

  const assignMemberParty = useCallback(
    async (playerId: string, partyId: string | null) => {
      if (!activeCampaign?.id) return { success: false, error: 'Nessuna campagna selezionata.' };
      try {
        const res = await postMobileCampaignManageAction<{ ok: boolean; message?: string }>(
          activeCampaign.id,
          { action: 'assign_member_party', playerId, partyId },
        );
        await loadManagementSnapshot(activeCampaign.id);
        return { success: true, message: res.message };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile spostare il giocatore.' };
      }
    },
    [activeCampaign?.id, loadManagementSnapshot],
  );

  const createParty = useCallback(
    async (name: string, color?: string | null) => {
      if (!activeCampaign?.id) return { success: false, error: 'Nessuna campagna selezionata.' };
      try {
        const res = await postMobileCampaignManageAction<{ ok: boolean; message?: string }>(
          activeCampaign.id,
          { action: 'create_party', name, color: color ?? null },
        );
        await loadManagementSnapshot(activeCampaign.id);
        return { success: true, message: res.message };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile creare il gruppo.' };
      }
    },
    [activeCampaign?.id, loadManagementSnapshot],
  );

  const deleteParty = useCallback(
    async (partyId: string) => {
      if (!activeCampaign?.id) return { success: false, error: 'Nessuna campagna selezionata.' };
      try {
        const res = await postMobileCampaignManageAction<{ ok: boolean; message?: string }>(
          activeCampaign.id,
          { action: 'delete_party', partyId },
        );
        await Promise.all([
          loadManagementSnapshot(activeCampaign.id),
          loadCampaignDetails(activeCampaign.id),
        ]);
        return { success: true, message: res.message };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile eliminare il gruppo.' };
      }
    },
    [activeCampaign?.id, loadManagementSnapshot, loadCampaignDetails],
  );

  const assignCharacterToPlayer = useCallback(
    async (characterId: string, playerId: string | null) => {
      if (!activeCampaign?.id) return { success: false, error: 'Nessuna campagna selezionata.' };
      try {
        const res = await postMobileCampaignManageAction<{
          ok: boolean;
          assigned_to: string | null;
          message?: string;
        }>(activeCampaign.id, {
          action: 'assign_character',
          characterId,
          playerId,
        });
        setCharacters((prev) =>
          prev.map((c) => (c.id === characterId ? { ...c, assigned_to: playerId } : c)),
        );
        await loadManagementSnapshot(activeCampaign.id);
        return { success: true, message: res.message };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile assegnare il personaggio.' };
      }
    },
    [activeCampaign?.id, loadManagementSnapshot],
  );

  const updateCampaignSettings = useCallback(
    async (patch: UpdateCampaignSettingsInput) => {
      if (!activeCampaign?.id) return { success: false, error: 'Nessuna campagna selezionata.' };
      try {
        const res = await postMobileCampaignManageAction<{
          ok: boolean;
          message?: string;
        }>(activeCampaign.id, {
          action: patch.conclude ? 'conclude_campaign' : 'update_campaign_settings',
          ...patch,
        });
        if (patch.conclude) {
          await refreshGlobalCampaigns();
          return { success: true, message: res.message };
        }
        await Promise.all([
          refreshGlobalCampaigns(),
          loadManagementSnapshot(activeCampaign.id),
        ]);
        return { success: true, message: res.message };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Impossibile salvare le impostazioni.' };
      }
    },
    [activeCampaign?.id, refreshGlobalCampaigns, loadManagementSnapshot],
  );

  const value = useMemo<GmCampaignContextType>(
    () => ({
      campaigns,
      activeCampaign,
      sessions,
      allGuildSessions,
      activeSession,
      characters,
      managementSnapshot,
      isLoadingManagement,
      managementError,
      isLoading,
      isRefreshing,
      error,
      selectCampaign,
      selectSession,
      refreshCampaigns: refreshGlobalCampaigns,
      refreshSessionData,
      refreshManagement,
      updateCharacterHp,
      updateCharacterXp,
      createSession,
      updateSession,
      deleteSession,
      fetchSessionSignups,
      updateSignupStatus,
      removeSignup,
      addPlayerToSession,
      fetchCampaignCandidates,
      addCampaignMember,
      removeCampaignMember,
      assignMemberParty,
      createParty,
      deleteParty,
      assignCharacterToPlayer,
      updateCampaignSettings,
    }),
    [
      campaigns,
      activeCampaign,
      sessions,
      allGuildSessions,
      activeSession,
      characters,
      managementSnapshot,
      isLoadingManagement,
      managementError,
      isLoading,
      isRefreshing,
      error,
      selectCampaign,
      selectSession,
      refreshGlobalCampaigns,
      refreshSessionData,
      refreshManagement,
      updateCharacterHp,
      updateCharacterXp,
      createSession,
      updateSession,
      deleteSession,
      fetchSessionSignups,
      updateSignupStatus,
      removeSignup,
      addPlayerToSession,
      fetchCampaignCandidates,
      addCampaignMember,
      removeCampaignMember,
      assignMemberParty,
      createParty,
      deleteParty,
      assignCharacterToPlayer,
      updateCampaignSettings,
    ],
  );

  return <GmCampaignContext.Provider value={value}>{children}</GmCampaignContext.Provider>;
};

export const useGmCampaignsContext = () => {
  const context = useContext(GmCampaignContext);
  if (!context) {
    throw new Error('useGmCampaigns must be used within a GmCampaignProvider');
  }
  return context;
};

export default useGmCampaignsContext;
