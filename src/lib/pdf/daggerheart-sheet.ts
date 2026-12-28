// Scheda Daggerheart in PDF (PG-07): A4 verticale in bianco e nero, grafica originale.
// Foglio 1 «al tavolo», foglio 2 «preparazione», con pagine di continuazione. Nessun testo viene tagliato
// né rimpicciolito: quello che non sta in un foglio prosegue nel successivo.
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { TRAITS, type DhEntry, type DhEntryKind, type DhEntryOf, type Feature, type Trait } from "@/lib/daggerheart/catalog";
import type { DhChoices } from "@/lib/daggerheart/choices";
import type { Derived } from "@/lib/daggerheart/derive";
import { sanitizeTextForStandardPdfFont } from "@/lib/pdf/winansi-text";

export type DaggerheartSheetPdfInput = { choices: DhChoices; derived: Derived; entries: DhEntry[] };

const TRAIT_LABELS: Record<Trait, string> = {
  agility: "Agilità",
  strength: "Forza",
  finesse: "Astuzia",
  instinct: "Istinto",
  presence: "Presenza",
  knowledge: "Conoscenza",
};
const SUBCLASS_TIER_LABELS = { base: "Base", specialization: "Specializzazione", mastery: "Maestria" } as const;
const HOPE_SLOTS = 6;

const WIDTH = 595.28;
const HEIGHT = 841.89;
const MARGIN = 36;
const CONTENT = WIDTH - MARGIN * 2;
const BOTTOM = 42;
const INK = rgb(0, 0, 0);
const MUTED = rgb(0.32, 0.32, 0.32);
const RULE = rgb(0.65, 0.65, 0.65);
const WHITE = rgb(1, 1, 1);

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** A capo per parole; le parole più larghe della colonna si spezzano per caratteri. */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of sanitizeTextForStandardPdfFont(text).replace(/\r\n?/g, "\n").split("\n")) {
    let line = "";
    for (let word of paragraph.split(/[ \t]+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(joined, size) <= width) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      while (font.widthOfTextAtSize(word, size) > width && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut--;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

type TextStyle = { size?: number; bold?: boolean; italic?: boolean; color?: ReturnType<typeof rgb> };

class Sheet {
  page!: PDFPage;
  /** Bordo superiore dello spazio ancora libero. */
  y = 0;
  private title = "";

  constructor(
    private doc: PDFDocument,
    private fonts: { regular: PDFFont; bold: PDFFont; italic: PDFFont },
    private owner: string
  ) {}

  font(style: TextStyle = {}) {
    return style.bold ? this.fonts.bold : style.italic ? this.fonts.italic : this.fonts.regular;
  }

  lines(text: string, width: number, style: TextStyle = {}) {
    return wrap(text, this.font(style), style.size ?? 9, width);
  }

  /** Scrive una riga con la linea di base a `y`. */
  draw(text: string, x: number, y: number, style: TextStyle = {}) {
    this.page.drawText(sanitizeTextForStandardPdfFont(text), {
      x, y, size: style.size ?? 9, font: this.font(style), color: style.color ?? INK,
    });
  }

  centered(text: string, x: number, width: number, y: number, style: TextStyle = {}) {
    const clean = sanitizeTextForStandardPdfFont(text);
    this.draw(clean, x + (width - this.font(style).widthOfTextAtSize(clean, style.size ?? 9)) / 2, y, style);
  }

  line(x1: number, y1: number, x2: number, y2: number, thickness = 0.5, color = RULE) {
    this.page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color });
  }

  box(x: number, y: number, width: number, height: number, borderWidth = 0.8) {
    this.page.drawRectangle({ x, y, width, height, borderWidth, borderColor: INK, color: WHITE });
  }

  /** Rombo decorativo, pieno o vuoto, centrato in (x, y). */
  diamond(x: number, y: number, r: number, filled = true) {
    this.page.drawSvgPath(`M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`, {
      x, y, color: filled ? INK : WHITE, borderColor: INK, borderWidth: 0.8,
    });
  }

  newPage(title: string, continued = false) {
    this.title = title;
    this.page = this.doc.addPage([WIDTH, HEIGHT]);
    let y = HEIGHT - 30;
    this.diamond(MARGIN + 4, y + 3, 4);
    this.draw("BARBER & DRAGONS", MARGIN + 13, y, { size: 9, bold: true });
    const label = continued ? `${title} (segue)` : title;
    const labelWidth = this.fonts.bold.widthOfTextAtSize(label, 9);
    this.draw(label, WIDTH - MARGIN - labelWidth, y, { size: 9, bold: true });
    y -= 7;
    this.line(MARGIN, y, WIDTH - MARGIN, y, 1.5, INK);
    this.line(MARGIN, y - 3, WIDTH - MARGIN, y - 3, 0.5, INK);
    this.y = y - 10;
    if (continued) {
      for (const text of this.lines(this.owner, CONTENT, { size: 8, italic: true })) {
        this.draw(text, MARGIN, this.y - 8, { size: 8, italic: true, color: MUTED });
        this.y -= 10;
      }
      this.y -= 4;
    }
  }

  /** Apre una pagina di continuazione se non restano `height` punti. */
  ensure(height: number) {
    if (this.y - height >= BOTTOM) return false;
    this.newPage(this.title, true);
    return true;
  }

  section(title: string, keepWith = 30) {
    this.ensure(22 + keepWith);
    this.y -= 6;
    this.diamond(MARGIN + 3, this.y - 7, 3);
    this.draw(title.toUpperCase(), MARGIN + 11, this.y - 10, { size: 9.5, bold: true });
    const start = MARGIN + 17 + this.fonts.bold.widthOfTextAtSize(title.toUpperCase(), 9.5);
    this.line(start, this.y - 7, WIDTH - MARGIN, this.y - 7);
    this.y -= 17;
  }

  /** Testo a tutta larghezza (o da `x`), che prosegue da solo sulle pagine successive. */
  paragraph(text: string, style: TextStyle = {}, x = MARGIN, width = WIDTH - MARGIN - x) {
    const size = style.size ?? 9;
    for (const row of this.lines(text, width, style)) {
      this.ensure(size + 2.5);
      if (row) this.draw(row, x, this.y - size, style);
      this.y -= size + 2.5;
    }
  }

  feature(feature: Feature, source: string) {
    this.ensure(32);
    this.paragraph(`${feature.name}  -  ${source}`, { size: 9, bold: true });
    this.paragraph(feature.text, { size: 8.5 });
    this.y -= 4;
  }

  /** Privilegio di un'arma o dell'armatura, sotto la sua riga. */
  note(feature: Feature) {
    this.y -= 3;
    this.paragraph(`${feature.name}: ${feature.text}`, { size: 8, italic: true });
    this.y -= 1;
  }

  /** Riga di tabella: ogni cella va a capo nella propria colonna. */
  row(cells: string[], widths: number[], style: TextStyle = {}) {
    const size = style.size ?? 9;
    const columns = cells.map((cell, i) => this.lines(cell, widths[i] - 8, style));
    const height = Math.max(...columns.map((c) => c.length)) * (size + 2) + 6;
    this.ensure(height);
    let x = MARGIN;
    columns.forEach((column, i) => {
      column.forEach((text, n) => this.draw(text, x + 2, this.y - size - 2 - n * (size + 2), style));
      x += widths[i];
    });
    this.y -= height;
    this.line(MARGIN, this.y, WIDTH - MARGIN, this.y);
  }

  /** Caselle vuote da segnare a matita. */
  track(label: string, count: number, note = "") {
    this.ensure(20);
    this.draw(label, MARGIN, this.y - 12, { size: 9.5, bold: true });
    for (let i = 0; i < count; i++) this.box(MARGIN + 92 + i * 19, this.y - 15, 13, 13);
    if (count === 0) this.draw("nessuna casella", MARGIN + 92, this.y - 12, { size: 8.5, color: MUTED });
    if (note) this.draw(note, MARGIN + 98 + Math.max(count, 0) * 19, this.y - 12, { size: 8, color: MUTED });
    this.y -= 20;
  }

  /** Righe vuote per scrivere: almeno `min`, poi fino a `max` se c'è posto. */
  writingLines(min: number, max = min) {
    const step = 17;
    for (let i = 0; i < max; i++) {
      if (i < min) this.ensure(step);
      else if (this.y - step < BOTTOM) return;
      this.y -= step;
      this.line(MARGIN, this.y, WIDTH - MARGIN, this.y);
    }
  }

  footers() {
    const pages = this.doc.getPages();
    pages.forEach((page, i) => {
      this.page = page;
      const number = `${i + 1} / ${pages.length}`;
      this.draw(number, WIDTH - MARGIN - this.fonts.regular.widthOfTextAtSize(number, 8), 24, { size: 8, color: MUTED });
      this.draw("Daggerheart - scheda del personaggio", MARGIN, 24, { size: 8, color: MUTED });
    });
  }
}

export async function renderDaggerheartSheet(input: DaggerheartSheetPdfInput): Promise<Uint8Array> {
  const { choices, derived, entries } = input;
  const find = <K extends DhEntryKind>(kind: K, slug: string | null) =>
    entries.find((e): e is DhEntryOf<K> => e.kind === kind && e.slug === slug);

  const klass = find("class", choices.classSlug);
  const subclass = find("subclass", choices.subclassSlug);
  const ancestry = find("ancestry", choices.ancestrySlug);
  const community = find("community", choices.communitySlug);
  const armor = find("armor", choices.armor);
  if (!klass || !subclass || !ancestry || !community || !armor) {
    throw new Error("Voci di catalogo mancanti per la scheda Daggerheart.");
  }

  const doc = await PDFDocument.create();
  doc.setTitle(sanitizeTextForStandardPdfFont(`${choices.name} - scheda Daggerheart`));
  doc.setAuthor("Barber & Dragons");
  const sheet = new Sheet(
    doc,
    {
      regular: await doc.embedFont(StandardFonts.Helvetica),
      bold: await doc.embedFont(StandardFonts.HelveticaBold),
      italic: await doc.embedFont(StandardFonts.HelveticaOblique),
    },
    choices.name
  );

  // ───────── Foglio 1: al tavolo ─────────
  sheet.newPage("Foglio tavolo");

  const badge = 64;
  const top = sheet.y;
  sheet.box(WIDTH - MARGIN - badge, top - 46, badge, 46, 1.4);
  sheet.centered("LIVELLO", WIDTH - MARGIN - badge, badge, top - 11, { size: 7, bold: true });
  sheet.centered(String(derived.level), WIDTH - MARGIN - badge, badge, top - 32, { size: 20, bold: true });
  sheet.centered(`Rango ${derived.tier}`, WIDTH - MARGIN - badge, badge, top - 42, { size: 7.5 });

  const headerWidth = CONTENT - badge - 12;
  sheet.paragraph(choices.name, { size: 19, bold: true }, MARGIN, headerWidth);
  if (choices.pronouns.trim()) sheet.paragraph(choices.pronouns, { size: 9, italic: true }, MARGIN, headerWidth);
  sheet.paragraph(
    `${klass.name}  -  ${subclass.name} (${SUBCLASS_TIER_LABELS[derived.subclassTier]})`,
    { size: 10, bold: true }, MARGIN, headerWidth
  );
  sheet.paragraph(`Retaggio: ${ancestry.name}  -  ${community.name}`, { size: 10 }, MARGIN, headerWidth);
  sheet.y = Math.min(sheet.y, top - 48);

  // Tratti: il rombo pieno indica un tratto già segnato in questo rango.
  sheet.section("Tratti", 52);
  const traitWidth = (CONTENT - 5 * 6) / 6;
  TRAITS.forEach((trait, i) => {
    const x = MARGIN + i * (traitWidth + 6);
    sheet.box(x, sheet.y - 46, traitWidth, 46);
    sheet.centered(TRAIT_LABELS[trait], x, traitWidth, sheet.y - 12, { size: 8.5, bold: true });
    sheet.centered(signed(derived.traits[trait]), x, traitWidth, sheet.y - 35, { size: 18, bold: true });
    sheet.diamond(x + traitWidth - 8, sheet.y - 39, 3.5, derived.markedTraits.includes(trait));
  });
  sheet.y -= 50;
  sheet.paragraph("Rombo pieno: tratto segnato.", { size: 7.5, color: MUTED });

  sheet.section("Difesa e competenza", 46);
  const stats: [string, string][] = [
    ["Evasione", String(derived.evasion)],
    ["Soglia Maggiore", String(derived.thresholds.major)],
    ["Soglia Grave", String(derived.thresholds.severe)],
    ["Punteggio Armatura", String(derived.armorScore)],
    ["Competenza", String(derived.proficiency)],
  ];
  const statWidth = (CONTENT - 4 * 6) / 5;
  stats.forEach(([label, value], i) => {
    const x = MARGIN + i * (statWidth + 6);
    sheet.box(x, sheet.y - 40, statWidth, 40, 1.4);
    sheet.centered(label, x, statWidth, sheet.y - 11, { size: 8, bold: true });
    sheet.centered(value, x, statWidth, sheet.y - 32, { size: 17, bold: true });
  });
  sheet.y -= 44;
  sheet.paragraph(
    `Danni subiti: sotto ${derived.thresholds.major} segna 1 PF; da ${derived.thresholds.major} segna 2 PF; ` +
      `da ${derived.thresholds.severe} segna 3 PF.`,
    { size: 8, color: MUTED }
  );

  sheet.section("Risorse", 82);
  sheet.track("Punti Ferita", derived.hp);
  sheet.track("Stress", derived.stress);
  sheet.track("Speranza", HOPE_SLOTS, `si parte con ${derived.hope}`);
  sheet.track("Armatura", derived.armorScore);

  sheet.section("Esperienze", 34);
  for (const experience of derived.experiences) {
    sheet.row([signed(experience.bonus), experience.name], [40, CONTENT - 40], { size: 10 });
  }

  sheet.section("Attacchi e armatura", 50);
  const widths = [190, 72, 80, 95, CONTENT - 437];
  sheet.row(["Arma", "Tratto", "Portata", "Danni", "Mani"], widths, { size: 8, bold: true });
  for (const weapon of derived.weapons) {
    const data = find("weapon", weapon.slug)?.data;
    const type = data?.damageType === "magic" ? "magico" : "fisico";
    sheet.row(
      [weapon.name, TRAIT_LABELS[weapon.trait], weapon.range, `${weapon.damage} ${type}`, String(weapon.burden)],
      widths
    );
    if (data?.feature) sheet.note(data.feature);
  }
  sheet.row(
    [`Armatura: ${armor.name} (soglie base ${armor.data.major} / ${armor.data.severe}, punteggio ${armor.data.score})`],
    [CONTENT]
  );
  if (armor.data.feature) sheet.note(armor.data.feature);

  sheet.section("Privilegio della Speranza", 30);
  sheet.paragraph(`${klass.data.hopeFeature.name}: ${klass.data.hopeFeature.text}`, { size: 9 });

  if (sheet.y - 56 >= BOTTOM) {
    sheet.section("Condizioni e appunti al tavolo", 17);
    sheet.writingLines(1, 8);
  }

  // ───────── Foglio 2: preparazione ─────────
  sheet.newPage("Foglio preparazione");
  sheet.paragraph(choices.name, { size: 12, bold: true });

  sheet.section("Privilegi", 40);
  for (const feature of klass.data.features) sheet.feature(feature, klass.name);
  const subclassTiers = (["base", "specialization", "mastery"] as const).slice(
    0, ["base", "specialization", "mastery"].indexOf(derived.subclassTier) + 1
  );
  for (const tier of subclassTiers) {
    for (const feature of subclass.data[tier]) sheet.feature(feature, `${subclass.name}, ${SUBCLASS_TIER_LABELS[tier]}`);
  }
  for (const feature of ancestry.data.features) sheet.feature(feature, ancestry.name);
  for (const feature of community.data.features) sheet.feature(feature, community.name);

  sheet.section("Carte dominio", 40);
  const cardWidths = [250, 100, 50, 60, CONTENT - 460];
  sheet.row(["Carta", "Dominio", "Livello", "Richiamo", "Dove"], cardWidths, { size: 8, bold: true });
  const cards = [
    ...derived.loadout.map((slug) => [slug, "Dotazione"]),
    ...derived.vault.map((slug) => [slug, "Riserva"]),
  ];
  for (const [slug, place] of cards) {
    const card = find("domain_card", slug);
    if (!card) throw new Error("Voci di catalogo mancanti per la scheda Daggerheart.");
    const domain = card.data.domain.charAt(0).toUpperCase() + card.data.domain.slice(1);
    sheet.row([card.name, domain, String(card.data.level), String(card.data.recallCost), place], cardWidths);
  }

  sheet.section("Inventario e oro", 50);
  if (klass.data.items.length) sheet.paragraph(`Dotazione di classe: ${klass.data.items.join("; ")}.`);
  sheet.writingLines(1);
  sheet.ensure(20);
  sheet.y -= 17;
  ["Manciate", "Borse", "Forzieri"].forEach((label, i) => {
    const x = MARGIN + i * (CONTENT / 3);
    sheet.draw(`${label} d'oro`, x, sheet.y + 3, { size: 8.5, bold: true });
    sheet.line(x + 85, sheet.y, x + CONTENT / 3 - 12, sheet.y);
  });

  const story = (title: string, questions: string[], answer: string, emptyLines: number) => {
    sheet.section(title, 40);
    for (const question of questions) sheet.paragraph(`- ${question}`, { size: 8.5, italic: true });
    if (answer.trim()) {
      sheet.y -= 3;
      sheet.paragraph(answer.trim());
    }
    sheet.writingLines(answer.trim() ? 1 : emptyLines);
  };
  if (choices.description.trim()) {
    sheet.section("Aspetto e descrizione", 30);
    sheet.paragraph(choices.description.trim());
  }
  story("Storia", klass.data.backgroundQuestions, choices.background, 3);
  story("Legami", klass.data.bonds, choices.bonds, 3);

  // Solo nello spazio che resta: un foglio di soli appunti non serve.
  if (sheet.y - 57 >= BOTTOM) {
    sheet.section("Appunti", 34);
    sheet.writingLines(2, 30);
  }

  sheet.footers();
  return doc.save();
}
