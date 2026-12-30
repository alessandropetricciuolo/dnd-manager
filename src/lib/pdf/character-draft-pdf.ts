import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import fs from "node:fs/promises";
import path from "node:path";
import { sanitizeTextForStandardPdfFont } from "@/lib/pdf/winansi-text";
import type { CharacterAbilityKey, CharacterSheetV1, CharacterSkillKey } from "@/lib/character-sheet";
import type { GmDefinedFeatureInput } from "@/lib/character-sheet-mutations";
import { appendPdfTextSections, type PdfTextSection } from "@/lib/pdf/pdf-text-sections";
import { appendCharacterStoryToPdf } from "@/lib/pdf/append-character-story-page";

const abilities: Record<CharacterAbilityKey, string> = {
  str: "Forza", dex: "Destrezza", con: "Costituzione", int: "Intelligenza", wis: "Saggezza", cha: "Carisma",
};
const skills: Record<CharacterSkillKey, string> = {
  acrobatics: "Acrobazia", animal_handling: "Addestrare Animali", arcana: "Arcano", athletics: "Atletica",
  deception: "Inganno", history: "Storia", insight: "Intuizione", intimidation: "Intimidire",
  investigation: "Indagare", medicine: "Medicina", nature: "Natura", perception: "Percezione",
  performance: "Intrattenere", persuasion: "Persuasione", religion: "Religione",
  sleight_of_hand: "Rapidità di Mano", stealth: "Furtività", survival: "Sopravvivenza",
};
const signed = (n: number) => n >= 0 ? `+${n}` : String(n);

/** Prints the supplied sheet exactly as edited, including optional and overridden fields. */
export function characterDraftSections(sheet: CharacterSheetV1, features: GmDefinedFeatureInput[] = [], omitOverview = false): PdfTextSection[] {
  const sections: PdfTextSection[] = [];
  const add = (title: string, lines: Array<string | undefined | null>) => {
    const body = lines.filter((line): line is string => typeof line === "string" && line.trim().length > 0).join("\n\n");
    if (body) sections.push({ title, body });
  };
  const field = (label: string, value: string | number | null | undefined) =>
    value === undefined || value === null || value === "" ? undefined : `${label}: ${value}`;
  add("Identità", [
    ...(!omitOverview ? [
    field("Nome", sheet.characterName), field("Razza", sheet.raceLabel), field("Sottorazza", sheet.subraceLabel),
    field("Classe", sheet.classLabel), field("Sottoclasse", sheet.classSubclass), field("Livello", sheet.level),
    field("Background", sheet.backgroundLabel)] : []), field("Allineamento", sheet.alignment),
    field("Età", sheet.age), field("Altezza", sheet.height), field("Peso", sheet.weight), field("Sesso", sheet.sex),
  ]);
  add("Caratteristiche e difesa", [
    ...(!omitOverview ? Object.entries(abilities).map(([key, label]) => {
      const k = key as CharacterAbilityKey;
      const score = sheet.abilities?.[k], mod = sheet.abilityMods?.[k];
      return field(label, score === undefined ? undefined : `${score}${mod === undefined ? "" : ` (${signed(mod)})`}`);
    }) : []),
    ...(!omitOverview ? [
      field("Bonus competenza", sheet.proficiencyBonus), field("Classe Armatura", sheet.armorClass),
      field("PF massimi", sheet.hpMax), field("Dado Vita", sheet.hitDie), field("Dadi Vita totali", sheet.hitDiceTotal),
      field("Iniziativa", sheet.initiative === undefined ? undefined : signed(sheet.initiative)),
      field("Velocità", sheet.speed), field("Percezione passiva", sheet.passivePerception)] : []),
    field("Bonus iniziativa", sheet.initiativeBonus), field("Bonus Percezione passiva", sheet.passivePerceptionBonus),
    field("Tuttofare", sheet.jackOfAllTrades === undefined ? undefined : sheet.jackOfAllTrades ? "Sì" : "No"),
  ]);
  const checkText = (check: {value:number; proficient?:boolean; expertise?:boolean; bonusExtra?:number}) =>
    `${signed(check.value)}${check.expertise ? " (maestria)" : check.proficient ? " (competente)" : ""}${check.bonusExtra ? ` · Bonus extra ${signed(check.bonusExtra)}` : ""}`;
  if (!omitOverview) add("Tiri salvezza", Object.entries(sheet.savingThrows ?? {}).map(([k, v]) =>
    field(abilities[k as CharacterAbilityKey] ?? k, checkText(v))));
  if (!omitOverview) add("Abilità", Object.entries(sheet.skills ?? {}).map(([k, v]) =>
    field(skills[k as CharacterSkillKey] ?? k, checkText(v))));
  if (omitOverview) add("Bonus aggiuntivi", [
    ...Object.entries(sheet.savingThrows ?? {}).filter(([, v]) => !!v.bonusExtra)
      .map(([k, v]) => field(`TS ${abilities[k as CharacterAbilityKey] ?? k}`, signed(v.bonusExtra!))),
    ...Object.entries(sheet.skills ?? {}).filter(([, v]) => !!v.bonusExtra)
      .map(([k, v]) => field(skills[k as CharacterSkillKey] ?? k, signed(v.bonusExtra!))),
  ]);
  add("Attacchi", (sheet.weaponRows ?? []).map(w => [w.name, w.toHit, w.damage, w.type].filter(Boolean).join(" · ")));
  add("Equipaggiamento e competenze", [
    field("Inventario", sheet.inventory?.join(", ")), field("Lingue", sheet.languages?.join(", ")),
    field("Competenze", sheet.proficiencies?.join(", ")), field("Armature", sheet.armorProficiencies?.join(", ")),
    field("Armi", sheet.weaponProficiencies?.join(", ")), field("Strumenti", sheet.toolProficiencies?.join(", ")),
    field("Sensi", sheet.senses), field("Resistenze", sheet.resistances), field("Sintonia", sheet.attunements?.join(", ")),
  ]);
  add("Incantamento", [
    field("Classe", sheet.spellcastingClass), field("Caratteristica", sheet.spellcastingAbility ? abilities[sheet.spellcastingAbility] : undefined),
    field("CD", sheet.spellSaveDc), field("Bonus CD", sheet.spellDcBonus),
    field("Attacco magico", sheet.spellAttackBonus), field("Bonus attacco extra", sheet.spellAttackBonusExtra),
    field("Trucchetti conosciuti", sheet.cantripsKnown), field("Incantesimi preparati", sheet.spellsPrepared),
    ...Object.entries(sheet.spellSlots ?? {}).map(([level, count]) => field(`Slot livello ${level}`, count)),
  ]);
  add("Incantesimi", (sheet.spells ?? []).map(s => [
    `${s.name} (livello ${s.level})`, s.sourceLabel,
    s.origin ? ({ class: "Classe", subclass: "Sottoclasse", race: "Razza", feat: "Talento", item: "Oggetto", pact: "Patto", arcanum: "Arcanum" }[s.origin]) : undefined,
    s.ability ? abilities[s.ability] : undefined,
    s.prepared ? "Preparato" : undefined, s.alwaysPrepared ? "Sempre preparato" : undefined,
    s.ritual ? "Rituale" : undefined, s.concentration ? "Concentrazione" : undefined,
    s.verbal ? "V" : undefined, s.somatic ? "S" : undefined, s.material ? "M" : undefined,
    s.usesPerRest, s.castAtLevel !== undefined ? `Livello di lancio ${s.castAtLevel}` : undefined,
    s.castingTimeOverride, s.rangeOverride, s.summary, s.fullTextMd,
  ].filter(Boolean).join("\n\n")));
  add("Privilegi e tratti", [sheet.raceTraitsMd, sheet.subraceTraitsMd, sheet.classFeaturesMd, sheet.subclassFeaturesMd, sheet.backgroundMd]);
  add("Capacità a usi", features.map(f => `${f.name} · ${({ class: "Classe", subclass: "Sottoclasse", race: "Razza", feat: "Talento", background: "Background" })[f.source] ?? ""} · ${f.usesMax} usi · ${f.resetOn === "shortRest" ? "Riposo breve" : "Riposo lungo"}\n\n${f.description}`));
  add("Personalità e appunti", [
    field("Tratti", sheet.personality?.traits), field("Ideali", sheet.personality?.ideals),
    field("Legami", sheet.personality?.bonds), field("Difetti", sheet.personality?.flaws), field("Appunti", sheet.playerNotes),
  ]);
  return sections;
}

export async function renderCharacterDraftPdf(sheet: CharacterSheetV1, story?: string, features: GmDefinedFeatureInput[] = [], currentHp?: number | null): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Scheda personaggio");
  const page = pdf.addPage([595.28, 841.89]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const ink = rgb(0.13, 0.12, 0.11), muted = rgb(0.34, 0.32, 0.29), line = rgb(0.66, 0.63, 0.58);
  const text = (value: string | number | undefined | null, x: number, y: number, size: number, font = regular, width = 510) => {
    const s = sanitizeTextForStandardPdfFont(String(value ?? "—")).replace(/[\r\n]+/g, " ");
    const measured = font.widthOfTextAtSize(s, size);
    page.drawText(s, { x, y, size: measured > width ? size * width / measured : size, font, color: ink });
  };
  const box = (x: number, y: number, width: number, height: number) =>
    page.drawRectangle({ x, y, width, height, borderWidth: 0.7, borderColor: line });
  try {
    const logo = await pdf.embedPng(await fs.readFile(path.join(process.cwd(), "public", "logo.png")));
    const scale = Math.min(42 / logo.width, 42 / logo.height);
    page.drawImage(logo, { x: 34, y: 765, width: logo.width * scale, height: logo.height * scale });
  } catch { /* Il titolo resta leggibile anche senza il logo locale. */ }
  text("Barber & Dragons", 84, 791, 12, serif);
  text(sheet.characterName || "Scheda personaggio", 84, 765, 22, serif, 465);
  page.drawLine({ start: { x: 34, y: 750 }, end: { x: 561, y: 750 }, thickness: 1, color: ink });
  text([sheet.classLabel, sheet.classSubclass, sheet.level === undefined ? undefined : `Livello ${sheet.level}`].filter(Boolean).join(" · ") || "Classe / livello —", 34, 730, 11, bold);
  text([sheet.raceLabel, sheet.subraceLabel, sheet.backgroundLabel].filter(Boolean).join(" · ") || "Razza / background —", 34, 711, 10);
  const stats: Array<[string, string | number | undefined | null]> = [
    ["Classe Armatura", sheet.armorClass], ["PF massimi", sheet.hpMax],
    ["Iniziativa", sheet.initiative === undefined ? undefined : signed(sheet.initiative)],
    ["Velocità", sheet.speed], ["Bonus competenza", sheet.proficiencyBonus === undefined ? undefined : signed(sheet.proficiencyBonus)],
  ];
  stats.forEach(([label, value], i) => {
    const x = 34 + i * 106;
    box(x, 650, 101, 48);
    text(label, x + 5, 682, 8, bold, 91);
    text(value, x + 5, 660, 14, serif, 91);
  });
  text("Caratteristiche e tiri salvezza", 34, 627, 14, serif);
  Object.entries(abilities).forEach(([key, label], i) => {
    const k = key as CharacterAbilityKey, x = 34 + i * 88;
    box(x, 551, 83, 63);
    text(label, x + 4, 600, 8, bold, 75);
    const score = sheet.abilities?.[k], mod = sheet.abilityMods?.[k], save = sheet.savingThrows?.[k];
    text(score === undefined ? undefined : `${score}${mod === undefined ? "" : ` (${signed(mod)})`}`, x + 4, 580, 11, bold, 75);
    text(save ? `TS ${signed(save.value)}${save.proficient ? " *" : ""}` : "TS —", x + 4, 561, 8, regular, 75);
  });
  text("Abilità", 34, 526, 14, serif);
  text("* Competenza   ** Maestria", 375, 526, 8, regular, 180);
  Object.entries(skills).forEach(([key, label], i) => {
    const x = i < 9 ? 34 : 303, y = 503 - (i % 9) * 23;
    const check = sheet.skills?.[key as CharacterSkillKey];
    page.drawLine({ start: { x, y: y - 5 }, end: { x: x + 257, y: y - 5 }, thickness: 0.35, color: line });
    text(label, x + 2, y + 1, 10, regular, 180);
    text(check ? `${signed(check.value)}${check.expertise ? " **" : check.proficient ? " *" : ""}` : "—", x + 205, y + 1, 10, bold, 50);
  });
  if (currentHp != null) {
    text("PF attuali", 34, 294, 11, bold);
    text(currentHp, 110, 294, 10);
  }
  text("Dadi Vita", 34, 272, 11, bold);
  text([sheet.hitDiceTotal, sheet.hitDie].filter(v => v !== undefined).join(" × ") || undefined, 110, 272, 10);
  text("Percezione passiva", 303, 272, 11, bold);
  text(sheet.passivePerception, 426, 272, 10);
  page.drawLine({ start: { x: 34, y: 247 }, end: { x: 561, y: 247 }, thickness: 0.5, color: line });
  page.drawText("Barber & Dragons", { x: 34, y: 28, size: 8, font: regular, color: muted });
  const sections = characterDraftSections(sheet, features, true);
  if (!sections.length) sections.push({ title: "Scheda personaggio", body: "Scheda da compilare" });
  await appendPdfTextSections(pdf, sections, { documentTitle: "Barber & Dragons · Scheda personaggio" });
  if (story) await appendCharacterStoryToPdf(pdf, story);
  return pdf.save();
}
