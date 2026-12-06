type Signup = { player_id: string; status: string };
type Attendance = Readonly<Record<string, 'attended' | 'absent'>>;

export function getWhisperSessionRoster<T extends Signup>(
  signups: readonly T[],
  attendance: Attendance = {},
): T[] {
  const players = new Map<string, T>();
  const excluded = new Set<string>();
  for (const signup of signups) {
    const id = signup.player_id;
    if (signup.status === 'absent' || attendance[id] === 'absent') {
      excluded.add(id);
    }
    if (['confirmed', 'approved', 'attended'].includes(signup.status)) {
      players.set(id, signup);
    }
  }
  return [...players.values()].filter((signup) => !excluded.has(signup.player_id));
}
