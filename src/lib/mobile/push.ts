import { z } from 'zod';

export const pushDeviceSchema = z.object({
  token: z.string().regex(/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/).max(250),
  platform: z.enum(['ios', 'android']),
  enabled: z.boolean(),
  whispers: z.boolean(),
  sessions: z.boolean(),
  needs: z.boolean().default(false),
  whisperBadge: z.boolean().optional(),
}).strict();

export type PushJob = {
  id: number; user_id: string; token: string; kind: 'whisper' | 'session_changed' | 'session_reminder' | 'tamagotchi_need' | 'tamagotchi_dying' | 'tavern_milestone';
  campaign_id: string | null; session_id: string | null; character_id?: string | null; stat?: string | null; source_id: string; attempts: number;
  details?: { characterName?: string; campaignName?: string; milestone?: number } | null;
};

function milestoneMessage({ details }: PushJob) {
  if (!details?.characterName || !details.campaignName || !details.milestone) {
    return 'Un personaggio ha raggiunto un nuovo traguardo in Taverna!';
  }
  const points = details.milestone.toLocaleString('it-IT', { useGrouping: true });
  return `${details.characterName} di ${details.campaignName} ha raggiunto ${points} punti in Taverna!`;
}

export function pushPayload(job: PushJob, unread?: number) {
  const needMessages: Record<string, string> = {
    hunger: 'Il tuo personaggio ha fame. La Taverna lo aspetta.',
    energy: 'Il tuo personaggio è stanco. Il fuoco della Taverna è acceso.',
    happiness: 'Il tuo personaggio si annoia. Il Locandiere lo sfida a dadi.',
    hygiene: 'L’equipaggiamento del tuo personaggio ha bisogno di cure.',
  };
  return {
    to: job.token, sound: 'default', channelId: job.kind === 'whisper' && unread !== undefined ? 'whispers' : 'campaigns', title: 'Barber & Dragons',
    ...(job.kind === 'whisper' ? { priority: 'high' as const } : {}),
    ...(job.kind === 'whisper' && unread !== undefined ? { badge: unread } : {}),
    body: job.kind === 'whisper' ? 'Hai ricevuto un nuovo sussurro.' :
      job.kind === 'session_reminder' ? 'La tua sessione inizia tra circa un’ora.' :
      job.kind === 'tamagotchi_need' ? needMessages[job.stat ?? ''] ?? 'Il tuo personaggio ha bisogno di cure in Taverna.' :
      job.kind === 'tamagotchi_dying' ? 'Il tuo personaggio sta morendo. Corri in Taverna.' :
      job.kind === 'tavern_milestone' ? milestoneMessage(job) :
      'Una sessione a cui sei iscritto è stata aggiornata.',
    // Never put private message contents, player names or GM notes on the lock screen.
    // Tavern milestone alerts are the single approved exception: PG and campaign name only.
    data: {
      kind: job.kind, campaignId: job.campaign_id, sessionId: job.session_id, recipientId: job.user_id,
      ...(job.kind === 'whisper' ? { whisperId: job.source_id } : {}),
      ...(job.kind === 'tamagotchi_need' ? { characterId: job.character_id, stat: job.stat } : {}),
      ...(job.kind === 'tamagotchi_dying' || job.kind === 'tavern_milestone' ? { characterId: job.character_id } : {}),
    },
  };
}

export function ticketOutcome(ticket: { status?: string; id?: string; details?: { error?: string } } | undefined, attempt: number) {
  if (ticket?.status === 'ok' && ticket.id) return { status: 'ticket', ticket_id: ticket.id, last_error: null };
  const code = ticket?.details?.error || 'ExpoUnavailable';
  return { status: code === 'DeviceNotRegistered' || attempt >= 5 ? 'failed' : 'pending', ticket_id: null, last_error: code };
}

export function retryAt(attempt: number, now = Date.now()) {
  return new Date(now + Math.min(3600, 30 * 2 ** attempt) * 1000).toISOString();
}
