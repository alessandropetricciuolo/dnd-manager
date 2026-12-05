export const TAVERN_REWARD_THRESHOLD = 300;

export const TAVERN_WEARABLES = {
  hearth_scarf: { label: 'Sciarpa del Focolare', threshold: 150, slot: 'capeStyle' },
  firefly_lantern: { label: 'Lanterna Lucciola', threshold: 650, slot: 'offHand' },
  innkeeper_cap: { label: 'Cappello del Locandiere', threshold: 1100, slot: 'headgear' },
} as const;

const TAVERN_MILESTONES = [
  { ...TAVERN_WEARABLES.hearth_scarf, isCup: false },
  { label: 'Coppa di Rame', threshold: TAVERN_REWARD_THRESHOLD, isCup: true },
  { ...TAVERN_WEARABLES.firefly_lantern, isCup: false },
  { ...TAVERN_WEARABLES.innkeeper_cap, isCup: false },
];

export function getNextTavernReward(score: number, hasCup: boolean) {
  return TAVERN_MILESTONES.find((reward) => score < reward.threshold && !(reward.isCup && hasCup));
}
