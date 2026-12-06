import { supabase } from './supabase';
import type {
  MobileCampaignManageSnapshot,
  MobileContentAccessEntry,
  Session,
  SessionSignupDetail,
  SessionSignupStatus,
} from '../types';

function resolveWebBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_WEB_APP_URL || 'https://barberanddragons.com').replace(
    /\/$/,
    '',
  );
}

async function getBearerToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Sessione scaduta. Accedi nuovamente.');
  }
  return token;
}

async function authedJsonFetch<T = any>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = await getBearerToken();
  const res = await fetch(`${resolveWebBaseUrl()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(18000),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof body?.message === 'string' && body.message.trim()
        ? body.message.trim()
        : typeof body?.error === 'string'
          ? body.error
          : `Errore di rete (${res.status})`;
    throw new Error(msg);
  }
  return body as T;
}

export async function fetchMobileCampaignManagement(
  campaignId: string,
): Promise<MobileCampaignManageSnapshot> {
  return authedJsonFetch<MobileCampaignManageSnapshot>(
    `/api/mobile/campaigns/${encodeURIComponent(campaignId)}/manage`,
    { method: 'GET' },
  );
}

export async function postMobileCampaignManageAction<T = any>(
  campaignId: string,
  payload: Record<string, unknown>,
): Promise<T> {
  return authedJsonFetch<T>(
    `/api/mobile/campaigns/${encodeURIComponent(campaignId)}/manage`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export async function fetchMobileContentAccess(
  campaignId: string,
  playerId: string,
): Promise<MobileContentAccessEntry[]> {
  const res = await authedJsonFetch<{ items: MobileContentAccessEntry[] }>(
    `/api/mobile/campaigns/${encodeURIComponent(campaignId)}/content-access?playerId=${encodeURIComponent(playerId)}`,
    { method: 'GET' },
  );
  return res.items || [];
}

export async function syncMobileContentAccess(
  campaignId: string,
  payload: {
    playerId?: string;
    partyId?: string;
    changes: Array<{ id: string; type: 'wiki' | 'map'; granted: boolean }>;
  },
): Promise<{ ok: boolean; message: string; updatedPlayersCount?: number }> {
  return authedJsonFetch(
    `/api/mobile/campaigns/${encodeURIComponent(campaignId)}/content-access`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
  );
}

export async function fetchMobileSessionSignups(
  campaignId: string,
  sessionId: string,
): Promise<{
  signups: SessionSignupDetail[];
  candidates: Array<{ playerId: string; name: string; avatarUrl: string | null }>;
}> {
  return authedJsonFetch(
    `/api/mobile/campaigns/${encodeURIComponent(campaignId)}/sessions/${encodeURIComponent(sessionId)}/signups`,
    { method: 'GET' },
  );
}

export function fetchMobileSessionAttendance(sessionId: string) {
  return authedJsonFetch<{
    draft: { attendance?: Record<string, 'attended' | 'absent'> } | null;
    status: Session['status'];
  }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/xp-draft`,
    { cache: 'no-store' },
  );
}

export async function postMobileSessionSignupAction(
  campaignId: string,
  sessionId: string,
  payload:
    | { action: 'add_signup'; playerId: string }
    | { action: 'update_status'; signupId: string; status: SessionSignupStatus }
    | { action: 'remove_signup'; signupId: string },
): Promise<{ ok: boolean; message: string }> {
  return authedJsonFetch(
    `/api/mobile/campaigns/${encodeURIComponent(campaignId)}/sessions/${encodeURIComponent(sessionId)}/signups`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export type { Session };
