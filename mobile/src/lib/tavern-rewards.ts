export const TAVERN_REWARD_THRESHOLD = 300;

export const TAVERN_WEARABLES = {
  hearth_scarf: { label: 'Sciarpa del Focolare', threshold: 150, slot: 'capeStyle' },
  firefly_lantern: { label: 'Lanterna Lucciola', threshold: 650, slot: 'offHand' },
  innkeeper_cap: { label: 'Cappello del Locandiere', threshold: 1100, slot: 'headgear' },
  wanderer_cape: { label: 'Mantello del Viandante', threshold: 2000, slot: 'capeStyle' },
  silver_mug: { label: 'Boccale d’Argento', threshold: 3500, slot: 'offHand' },
  dragon_pin: { label: 'Spilla del Drago', threshold: 5000, slot: 'brooch' },
  musketeer_hat: { label: 'Cappello da Moschettiere', threshold: 7500, slot: 'headgear' },
  ember_sword: { label: 'Spada della Brace', threshold: 10000, slot: 'mainHand' },
  star_cape: { label: 'Mantello delle Stelle', threshold: 15000, slot: 'capeStyle' },
  griffin_shield: { label: 'Scudo del Grifone', threshold: 40000, slot: 'offHand' },
  aurora_cape: { label: 'Mantello dell’Aurora', threshold: 60000, slot: 'capeStyle' },
  dragon_blade: { label: 'Lama del Drago', threshold: 80000, slot: 'mainHand' },
  dragon_crown: { label: 'Corona del Drago', threshold: 100000, slot: 'headgear' },
} as const;

const DRAGON_BANNER = { label: 'Stendardo del Drago', threshold: 25000 };
const STAR_INTERVAL = 5000;

const TAVERN_MILESTONES = [
  ...Object.values(TAVERN_WEARABLES).map((reward) => ({ ...reward, isCup: false })),
  { label: 'Coppa di Rame', threshold: TAVERN_REWARD_THRESHOLD, isCup: true },
  { ...DRAGON_BANNER, isCup: false },
].sort((a, b) => a.threshold - b.threshold);

export function getDragonBannerStars(score: number): number | null {
  if (score < DRAGON_BANNER.threshold) return null;
  return Math.floor((score - DRAGON_BANNER.threshold) / STAR_INTERVAL);
}

export function getNextTavernReward(score: number, hasCup: boolean) {
  const next = TAVERN_MILESTONES.find((reward) => score < reward.threshold && !(reward.isCup && hasCup));
  const stars = getDragonBannerStars(score);
  if (stars === null) return next;

  const starThreshold = DRAGON_BANNER.threshold + (stars + 1) * STAR_INTERVAL;
  if (next && next.threshold === starThreshold) {
    return { ...next, label: next.label + ' + ★' };
  }
  return { label: 'Stella sullo stendardo', threshold: starThreshold, isCup: false };
}
