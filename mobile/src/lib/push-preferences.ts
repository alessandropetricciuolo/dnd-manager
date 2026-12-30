export type Preferences = { whispers: boolean; sessions: boolean; needs: boolean };
// needsChosen marks an explicit choice: older installs saved needs:false on their own.
export type StoredPreferences = Preferences & { needsChosen?: true };

export const defaultPreferences: Preferences = { whispers: true, sessions: true, needs: true };

export function parseStoredPreferences(raw: string): { preferences: StoredPreferences; enabled: boolean } {
  const stored = JSON.parse(raw);
  const chosen = stored.needsChosen === true;
  return {
    preferences: {
      whispers: stored.whispers !== false, sessions: stored.sessions !== false,
      needs: chosen ? stored.needs === true : true,
      ...(chosen ? { needsChosen: true as const } : {}),
    },
    enabled: Boolean(stored.enabled),
  };
}

export function applyPreferences(current: StoredPreferences, next: Partial<Preferences>): StoredPreferences {
  return { ...current, ...next, ...(next.needs !== undefined ? { needsChosen: true as const } : {}) };
}

// The server schema is strict: only the three categories may be sent.
export function serverPreferences({ whispers, sessions, needs }: StoredPreferences): Preferences {
  return { whispers, sessions, needs };
}
