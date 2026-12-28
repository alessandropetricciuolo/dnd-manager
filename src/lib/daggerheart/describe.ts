// Testi di scheda condivisi fra Web e PDF.
import type { DhEntryOf, Trait } from "./catalog";

export const TRAIT_LABELS: Record<Trait, string> = {
  agility: "Agilità",
  strength: "Forza",
  finesse: "Astuzia",
  instinct: "Istinto",
  presence: "Presenza",
  knowledge: "Conoscenza",
};

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const tiers = (list: number[]) => list.join(" o ");

/** Statistiche di una forma bestiale: bonus, attacco, vantaggi e regole di potenziamento o ibridazione. */
export function beastformLines({ data }: DhEntryOf<"beastform">): string[] {
  const lines: string[] = [];
  const bonuses = [
    data.trait && data.traitBonus ? `${TRAIT_LABELS[data.trait]} ${signed(data.traitBonus)}` : "",
    data.evasionBonus ? `Evasione ${signed(data.evasionBonus)}` : "",
  ].filter(Boolean);
  if (bonuses.length) lines.push(bonuses.join(" · "));
  const { attack, upgrade, hybrid } = data;
  if (attack)
    lines.push(`Attacco: ${attack.range}, ${TRAIT_LABELS[attack.trait]}, ${attack.die}${attack.bonus ? signed(attack.bonus) : ""} (usa la tua Competenza)`);
  if (upgrade)
    lines.push(
      [
        `Potenzia una forma di rango ${tiers(upgrade.baseTiers)}: danni ${signed(upgrade.damageBonus)}`,
        `tratto ${signed(upgrade.traitBonus)}`,
        `Evasione ${signed(upgrade.evasionBonus)}`,
        upgrade.dieSteps ? "dado di danno di una taglia superiore" : "",
      ].filter(Boolean).join(", "),
    );
  if (hybrid)
    lines.push(
      `Ibrida ${hybrid.forms} forme di rango ${tiers(hybrid.baseTiers)}: ${hybrid.advantages} vantaggi e ${hybrid.features} privilegi` +
        (hybrid.stress ? `, Stress aggiuntivi da segnare: ${hybrid.stress}` : ""),
    );
  if (data.advantages.length) lines.push(`Vantaggio: ${data.advantages.join(", ")}`);
  return lines;
}
