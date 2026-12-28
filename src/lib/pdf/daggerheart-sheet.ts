// Scheda Daggerheart in PDF (PG-07): A4 verticale in bianco e nero, identità Barber & Dragons
// (insegna a doppio filo, listino a puntini, caselle a rombo; vedi docs/STILE_DAGGERHEART.md).
// Foglio 1 «al tavolo», foglio 2 «preparazione», con pagine di continuazione. Nessun testo viene tagliato
// né rimpicciolito: quello che non sta in un foglio prosegue nel successivo.
import {
  appendBezierCurve, clip, closePath, endPath, LineCapStyle, moveTo, PDFDocument, popGraphicsState,
  pushGraphicsState, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage,
} from "pdf-lib";
import { TRAITS, type DhEntry, type DhEntryKind, type DhEntryOf, type Feature } from "@/lib/daggerheart/catalog";
import type { SheetChoices, SheetDerived } from "@/lib/daggerheart/derive";
import type { Portrait } from "@/lib/daggerheart/portrait.server";
import type { DhManual } from "@/lib/daggerheart/manual";
import { beastformLines, TRAIT_LABELS } from "@/lib/daggerheart/describe";
import { sanitizeTextForStandardPdfFont } from "@/lib/pdf/winansi-text";

/** `manual` è presente per le schede trascritte: i valori `null` si stampano come mancanti, da completare a matita. */
export type DaggerheartSheetPdfInput = {
  choices: SheetChoices;
  derived: SheetDerived;
  entries: DhEntry[];
  manual?: DhManual;
  portrait?: Portrait | null;
};

const DASH = "—";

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

const signed = (n: number | null) => (n === null ? DASH : n > 0 ? `+${n}` : `${n}`);
const shown = (n: number | null) => (n === null ? DASH : String(n));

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

type TextStyle = { size?: number; bold?: boolean; italic?: boolean; serif?: boolean; color?: ReturnType<typeof rgb> };

/** Rettangolo con gli angoli incavati (quarti di cerchio rivolti verso l'interno), coordinate SVG. */
function insegnaPath(width: number, height: number, r: number) {
  const k = 0.5523 * r;
  const w = width;
  const h = height;
  return [
    `M ${r} 0 L ${w - r} 0`,
    `C ${w - r} ${k} ${w - k} ${r} ${w} ${r}`,
    `L ${w} ${h - r}`,
    `C ${w - k} ${h - r} ${w - r} ${h - k} ${w - r} ${h}`,
    `L ${r} ${h}`,
    `C ${r} ${h - k} ${k} ${h - r} 0 ${h - r}`,
    `L 0 ${r}`,
    `C ${k} ${r} ${r} ${k} ${r} 0 Z`,
  ].join(" ");
}

export class Sheet {
  page!: PDFPage;
  /** Bordo superiore dello spazio ancora libero. */
  y = 0;
  private title = "";
  /** Nome del foglio di ogni pagina, stampato a piè di pagina. */
  private labels: string[] = [];

  constructor(
    private doc: PDFDocument,
    private fonts: { regular: PDFFont; bold: PDFFont; italic: PDFFont; serif: PDFFont },
    private owner: string
  ) {}

  font(style: TextStyle = {}) {
    if (style.serif) return this.fonts.serif;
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

  /** Insegna da bottega: doppio filo con angoli incavati; (x, top) è l'angolo in alto a sinistra. */
  insegna(x: number, top: number, width: number, height: number) {
    this.page.drawSvgPath(insegnaPath(width, height, 14), { x, y: top, borderColor: INK, borderWidth: 1.8 });
    this.page.drawSvgPath(insegnaPath(width - 9, height - 9, 12), {
      x: x + 4.5, y: top - 4.5, borderColor: INK, borderWidth: 0.6,
    });
  }

  /** Ritratto ritagliato in un cerchio centrato in (x, y): riempie il cerchio senza deformarsi. */
  portrait(image: PDFImage, x: number, y: number, r: number) {
    const k = 0.5523 * r;
    const scale = Math.max((r * 2) / image.width, (r * 2) / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    this.page.pushOperators(
      pushGraphicsState(),
      moveTo(x + r, y),
      appendBezierCurve(x + r, y + k, x + k, y + r, x, y + r),
      appendBezierCurve(x - k, y + r, x - r, y + k, x - r, y),
      appendBezierCurve(x - r, y - k, x - k, y - r, x, y - r),
      appendBezierCurve(x + k, y - r, x + r, y - k, x + r, y),
      closePath(),
      clip(),
      endPath()
    );
    this.page.drawImage(image, { x: x - width / 2, y: y - height / 2, width, height });
    this.page.pushOperators(popGraphicsState());
    this.page.drawCircle({ x, y, size: r, borderColor: INK, borderWidth: 1.2 });
  }

  /** Piccolo d20 in contorno, centrato in (x, y). */
  d20(x: number, y: number, r: number) {
    const a = r * 0.866;
    const b = r * 0.5;
    const outline = `M 0 ${-r} L ${a} ${-b} L ${a} ${b} L 0 ${r} L ${-a} ${b} L ${-a} ${-b} Z`;
    const top = -r * 0.55;
    const side = r * 0.48;
    const low = r * 0.28;
    const face = `M 0 ${top} L ${side} ${low} L ${-side} ${low} Z`;
    const edges = [
      `M 0 ${-r} L 0 ${top}`,
      `M ${-a} ${-b} L 0 ${top} L ${a} ${-b}`,
      `M ${-a} ${-b} L ${-side} ${low} L ${-a} ${b}`,
      `M ${a} ${-b} L ${side} ${low} L ${a} ${b}`,
      `M ${-side} ${low} L 0 ${r} L ${side} ${low}`,
    ];
    this.page.drawSvgPath(outline, { x, y, borderColor: INK, borderWidth: 1 });
    for (const path of [face, ...edges]) this.page.drawSvgPath(path, { x, y, borderColor: INK, borderWidth: 0.5 });
  }

  /** Voce di listino: etichetta, puntini guida, valore allineato a destra. */
  entry(label: string, value: string, x: number, width: number, y: number) {
    this.draw(label, x, y, { size: 9.5 });
    this.draw(value, x + width - this.fonts.serif.widthOfTextAtSize(value, 14), y, { size: 14, serif: true });
    this.page.drawLine({
      start: { x: x + this.fonts.regular.widthOfTextAtSize(label, 9.5) + 5, y: y + 1 },
      end: { x: x + width - this.fonts.serif.widthOfTextAtSize(value, 14) - 5, y: y + 1 },
      thickness: 1.1,
      color: MUTED,
      dashArray: [0, 4],
      lineCap: LineCapStyle.Round,
    });
  }

  /** Rombo decorativo, pieno o vuoto, centrato in (x, y). */
  diamond(x: number, y: number, r: number, filled = true) {
    this.page.drawSvgPath(`M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`, {
      x, y, color: filled ? INK : WHITE, borderColor: INK, borderWidth: 0.8,
    });
  }

  /** Nuova pagina. L'intestazione leggera è per tutte, tranne il foglio 1 che porta l'insegna. */
  newPage(title: string, continued = false, header = true) {
    this.title = title;
    this.page = this.doc.addPage([WIDTH, HEIGHT]);
    const label = continued ? `${title} (segue)` : title;
    this.labels.push(header ? "" : label);
    if (!header) {
      this.y = HEIGHT - 28;
      return;
    }
    let y = HEIGHT - 36;
    this.draw("Barber & Dragons", MARGIN, y, { size: 13, serif: true });
    const labelWidth = this.fonts.serif.widthOfTextAtSize(label, 11);
    this.draw(label, WIDTH - MARGIN - labelWidth, y, { size: 11, serif: true });
    y -= 8;
    this.line(MARGIN, y, WIDTH - MARGIN, y, 1.4, INK);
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
    this.ensure(26 + keepWith);
    this.heading(title, MARGIN, CONTENT);
    this.y -= 22;
  }

  /** Titolo di sezione con filetto, a partire da `this.y`; non sposta il cursore. */
  heading(title: string, x: number, width: number) {
    this.draw(title, x, this.y - 15, { size: 12, serif: true });
    this.line(x + this.fonts.serif.widthOfTextAtSize(title, 12) + 7, this.y - 11, x + width, this.y - 11, 0.8, INK);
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

  /** Caselle a rombo da segnare a matita, al massimo 12 per riga. Ritorna l'altezza occupata. */
  track(label: string, total: number | null, x: number, note = "") {
    const count = total ?? 0;
    const perRow = 12;
    const start = x + 76;
    this.draw(label, x, this.y - 12, { size: 9.5, bold: true });
    for (let i = 0; i < count; i++) {
      this.diamond(start + 7 + (i % perRow) * 17.5, this.y - 8.5 - Math.floor(i / perRow) * 17, 7.5, false);
    }
    if (count === 0) this.draw(total === null ? "non compilato" : "nessuna casella", start, this.y - 12, { size: 8.5, color: MUTED });
    if (note && total !== null) this.draw(note, start + 6 + Math.min(count, perRow) * 17.5, this.y - 11.5, { size: 8, color: MUTED });
    const height = Math.max(1, Math.ceil(count / perRow)) * 17 + 4;
    this.y -= height;
    return height;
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

  footers(title = "Daggerheart - scheda del personaggio") {
    const pages = this.doc.getPages();
    pages.forEach((page, i) => {
      this.page = page;
      const number = `${i + 1} / ${pages.length}`;
      this.draw(number, WIDTH - MARGIN - this.fonts.regular.widthOfTextAtSize(number, 8), 24, { size: 8, color: MUTED });
      const sheetName = this.labels[i] ? `  ·  ${this.labels[i]}` : "";
      this.draw(`${title}${sheetName}`, MARGIN, 24, { size: 8, color: MUTED });
    });
  }
}

export async function createSheet(title: string, owner: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(sanitizeTextForStandardPdfFont(title));
  doc.setAuthor("Barber & Dragons");
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
    serif: await doc.embedFont(StandardFonts.TimesRomanBold),
  };
  return { doc, sheet: new Sheet(doc, fonts, owner) };
}

/** Il ritratto è facoltativo: un file che non si legge si ignora. */
async function embedPortrait(doc: PDFDocument, portrait: Portrait | null | undefined) {
  if (!portrait) return null;
  try {
    return portrait.type === "png" ? await doc.embedPng(portrait.bytes) : await doc.embedJpg(portrait.bytes);
  } catch {
    return null;
  }
}

/** Più schede in un solo PDF. In fronte-retro nessun foglio mescola due personaggi. */
export async function renderDaggerheartGroup(inputs: DaggerheartSheetPdfInput[]): Promise<Uint8Array> {
  const group = await PDFDocument.create();
  group.setTitle("Schede Daggerheart del gruppo");
  group.setAuthor("Barber & Dragons");
  for (const [i, input] of inputs.entries()) {
    const single = await PDFDocument.load(await renderDaggerheartSheet(input));
    for (const page of await group.copyPages(single, single.getPageIndices())) group.addPage(page);
    if (i < inputs.length - 1 && single.getPageCount() % 2 === 1) group.addPage([WIDTH, HEIGHT]);
  }
  return group.save();
}

export async function renderDaggerheartSheet(input: DaggerheartSheetPdfInput): Promise<Uint8Array> {
  const { choices, derived, entries, manual } = input;
  const find = <K extends DhEntryKind>(kind: K, slug: string | null) =>
    entries.find((e): e is DhEntryOf<K> => e.kind === kind && e.slug === slug);

  const klass = find("class", choices.classSlug);
  const subclass = find("subclass", choices.subclassSlug);
  const ancestry = find("ancestry", choices.ancestrySlug);
  const community = find("community", choices.communitySlug);
  const armor = choices.armor ? find("armor", choices.armor) : undefined;
  // Una scheda trascritta può non avere sottoclasse, origine, comunità o armatura: mancano solo se indicate e assenti.
  const absent = (slug: string | null, entry: unknown) => !!slug && !entry;
  if (
    !klass || absent(choices.subclassSlug, subclass) || absent(choices.ancestrySlug, ancestry) ||
    absent(choices.communitySlug, community) || absent(choices.armor, armor)
  ) {
    throw new Error("Voci di catalogo mancanti per la scheda Daggerheart.");
  }

  const multi = derived.multiclass;
  const secondClass = multi ? find("class", multi.classSlug) : undefined;
  const secondSubclass = multi ? find("subclass", multi.subclassSlug) : undefined;
  if (multi && (!secondClass || !secondSubclass)) throw new Error("Voci di catalogo mancanti per la scheda Daggerheart.");
  const spellcast = (derived.spellcastTraits ?? []).map((t) => TRAIT_LABELS[t]).join(" o ");

  const { doc, sheet } = await createSheet(`${choices.name} - scheda Daggerheart`, choices.name);
  const image = await embedPortrait(doc, input.portrait);

  // ───────── Foglio 1: al tavolo ─────────
  sheet.newPage("Foglio tavolo", false, false);

  // L'insegna, una sola per documento: d20 a sinistra, livello a destra, nome al centro.
  const side = 80;
  const middle = CONTENT - side * 2 - 16;
  const identity: [string, TextStyle, number][] = [
    ["Barber & Dragons", { size: 11, serif: true }, 14],
    [choices.name, { size: 23, serif: true }, 25],
  ];
  if (choices.pronouns.trim()) identity.push([choices.pronouns, { size: 8.5, italic: true }, 11]);
  const tierLabel = derived.subclassTier ? ` (${SUBCLASS_TIER_LABELS[derived.subclassTier]})` : "";
  identity.push(
    [`${klass.name}  -  ${subclass ? `${subclass.name}${tierLabel}` : "sottoclasse non compilata"}`, { size: 10, bold: true }, 14],
    ...(secondClass && secondSubclass
      ? [[`Multiclasse: ${secondClass.name}  -  ${secondSubclass.name} (${multi!.domain})`, { size: 9.5, bold: true }, 13] as [string, TextStyle, number]]
      : []),
    [`Retaggio: ${ancestry?.name ?? DASH}  -  ${community?.name ?? DASH}`, { size: 9.5 }, 12]
  );
  if (spellcast) identity.push([`Tratto da Incantatore: ${spellcast}`, { size: 9 }, 12]);
  const rows = identity.flatMap(([text, style, step]) =>
    sheet.lines(text, middle, style).map((row) => ({ row, style, step }))
  );
  const top = sheet.y;
  const frame = Math.max(rows.reduce((sum, r) => sum + r.step, 0) + 24, image ? 92 : 0);
  sheet.insegna(MARGIN, top, CONTENT, frame);
  let baseline = top - 11;
  for (const { row, style, step } of rows) {
    baseline -= step;
    sheet.centered(row, MARGIN + side + 8, middle, baseline + 1, style);
  }
  const center = top - frame / 2;
  if (image) sheet.portrait(image, MARGIN + side / 2 + 6, center, 33);
  else sheet.d20(MARGIN + side / 2 + 4, center, 21);
  const right = WIDTH - MARGIN - side - 4;
  sheet.line(right, top - 16, right, top - frame + 16, 0.6, INK);
  sheet.centered("Livello", right, side, center + 19, { size: 10, serif: true });
  sheet.centered(String(derived.level), right, side, center - 9, { size: 30, serif: true });
  sheet.centered(`Rango ${derived.tier}`, right, side, center - 22, { size: 8 });
  sheet.y = top - frame - 6;

  // Tratti in una fascia unica; il rombo pieno indica un tratto già segnato in questo rango.
  sheet.section("Tratti", 58);
  const traitWidth = CONTENT / 6;
  const bandTop = sheet.y;
  sheet.line(MARGIN, bandTop, WIDTH - MARGIN, bandTop, 1.2, INK);
  sheet.line(MARGIN, bandTop - 44, WIDTH - MARGIN, bandTop - 44, 1.2, INK);
  TRAITS.forEach((trait, i) => {
    const x = MARGIN + i * traitWidth;
    if (i > 0) sheet.line(x, bandTop - 6, x, bandTop - 38, 0.5, INK);
    sheet.centered(TRAIT_LABELS[trait], x, traitWidth, bandTop - 13, { size: 8.5, bold: true });
    sheet.centered(signed(derived.traits[trait]), x, traitWidth, bandTop - 36, { size: 22, serif: true });
    sheet.diamond(x + traitWidth - 11, bandTop - 33, 3.5, derived.markedTraits.includes(trait));
  });
  sheet.y -= 46;
  sheet.paragraph("Rombo pieno: tratto segnato.", { size: 7.5, color: MUTED });

  // Due colonne: listino delle difese a sinistra, risorse da segnare a destra.
  const leftWidth = 196;
  const rightX = MARGIN + leftWidth + 22;
  sheet.y -= 4;
  sheet.ensure(150);
  const columnsTop = sheet.y;
  sheet.heading("Difesa e competenza", MARGIN, leftWidth);
  sheet.heading("Risorse", rightX, WIDTH - MARGIN - rightX);

  sheet.y -= 24;
  const stats: [string, number | null][] = [
    ["Evasione", derived.evasion],
    ["Soglia Maggiore", derived.thresholds.major],
    ["Soglia Grave", derived.thresholds.severe],
    ["Punteggio Armatura", derived.armorScore],
    ["Competenza", derived.proficiency],
  ];
  for (const [label, value] of stats) {
    sheet.entry(label, shown(value), MARGIN, leftWidth, sheet.y - 11);
    sheet.y -= 17;
  }
  sheet.y -= 3;
  const { major, severe } = derived.thresholds;
  sheet.paragraph(
    major === null || severe === null
      ? "Soglie di danno non compilate."
      : `Danni subiti: sotto ${major} segna 1 PF; da ${major} segna 2 PF; da ${severe} segna 3 PF.`,
    { size: 8, color: MUTED }, MARGIN, leftWidth
  );
  const leftBottom = sheet.y;

  sheet.y = columnsTop - 24;
  const marked = (value: number | null | undefined) =>
    value === null || value === undefined ? "" : `segnate: ${value}`;
  sheet.track("Punti Ferita", derived.hp, rightX, marked(manual?.current.hpMarked));
  sheet.track("Stress", derived.stress, rightX, marked(manual?.current.stressMarked));
  sheet.track(
    "Speranza",
    derived.hopeMax ?? HOPE_SLOTS,
    rightX,
    derived.hope === null ? "" : manual ? `sulla scheda: ${derived.hope}` : `si parte con ${derived.hope}`
  );
  sheet.track("Armatura", derived.armorScore, rightX, marked(manual?.current.armorMarked));
  sheet.y = Math.min(sheet.y, leftBottom) - 2;

  sheet.section("Esperienze", 34);
  if (!derived.experiences.length) sheet.paragraph("Non compilate.", { color: MUTED });
  for (const experience of derived.experiences) {
    sheet.row([signed(experience.bonus), experience.name], [40, CONTENT - 40], { size: 10 });
  }

  sheet.section("Attacchi e armatura", 50);
  const widths = [190, 72, 80, 95, CONTENT - 437];
  sheet.row(["Arma", "Tratto", "Portata", "Danni", "Mani"], widths, { size: 8, bold: true });
  for (const weapon of derived.weapons) {
    const data = find("weapon", weapon.slug)?.data;
    const type = data ? (data.damageType === "magic" ? " magico" : " fisico") : "";
    sheet.row(
      [
        weapon.name || DASH,
        weapon.trait ? TRAIT_LABELS[weapon.trait] : DASH,
        weapon.range || DASH,
        weapon.damage ? `${weapon.damage}${type}` : DASH,
        shown(weapon.burden),
      ],
      widths
    );
    if (data?.feature) sheet.note(data.feature);
  }
  sheet.row(
    [
      armor
        ? `Armatura: ${armor.name} (soglie base ${armor.data.major} / ${armor.data.severe}, punteggio ${armor.data.score})`
        : choices.armor === null
          ? "Armatura: nessuna"
          : `Armatura: ${manual?.armorName.trim() || "non compilata"}`,
    ],
    [CONTENT]
  );
  if (armor?.data.feature) sheet.note(armor.data.feature);

  sheet.section("Privilegio della Speranza", 30);
  sheet.paragraph(`${klass.data.hopeFeature.name}: ${klass.data.hopeFeature.text}`, { size: 9 });

  if (sheet.y - 56 >= BOTTOM) {
    sheet.section("Condizioni e appunti al tavolo", 17);
    sheet.writingLines(1, 8);
  }

  // ───────── Foglio 2: preparazione ─────────
  sheet.newPage("Foglio preparazione");
  sheet.paragraph(choices.name, { size: 15, serif: true });

  sheet.section("Privilegi", 40);
  for (const feature of klass.data.features) sheet.feature(feature, klass.name);
  const subclassTiers = (["base", "specialization", "mastery"] as const).slice(
    0, ["base", "specialization", "mastery"].indexOf(derived.subclassTier ?? "base") + 1
  );
  for (const tier of subclass ? subclassTiers : []) {
    for (const feature of subclass!.data[tier]) sheet.feature(feature, `${subclass!.name}, ${SUBCLASS_TIER_LABELS[tier]}`);
  }
  if (secondClass && secondSubclass) {
    for (const feature of secondClass.data.features) sheet.feature(feature, `${secondClass.name} (multiclasse)`);
    for (const feature of secondSubclass.data.base) sheet.feature(feature, `${secondSubclass.name}, Base (multiclasse)`);
  }
  for (const feature of ancestry?.data.features ?? []) sheet.feature(feature, ancestry!.name);
  for (const feature of community?.data.features ?? []) sheet.feature(feature, community!.name);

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
  (
    [
      ["Manciate", manual?.gold.handfuls],
      ["Borse", manual?.gold.bags],
      ["Forzieri", manual?.gold.chests],
    ] as const
  ).forEach(([label, value], i) => {
    const x = MARGIN + i * (CONTENT / 3);
    const known = value !== null && value !== undefined;
    sheet.draw(known ? `${label}: ${value}` : `${label} d'oro`, x, sheet.y + 3, { size: 8.5, bold: true });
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

  for (const [title, text] of [
    ["Avanzamenti noti", manual?.advancements],
    ["Appunti del Master", manual?.notes],
  ] as const) {
    if (!text?.trim()) continue;
    sheet.section(title, 30);
    sheet.paragraph(text.trim());
  }

  // Solo nello spazio che resta: un foglio di soli appunti non serve.
  if (sheet.y - 57 >= BOTTOM) {
    sheet.section("Appunti", 34);
    sheet.writingLines(2, 30);
  }

  const companion = derived.companion;
  if (companion) {
    const rules = entries.find((e): e is DhEntryOf<"companion"> => e.kind === "companion");
    if (!rules) throw new Error("Voci di catalogo mancanti per la scheda Daggerheart.");
    sheet.newPage("Compagno");
    sheet.paragraph(companion.name, { size: 15, serif: true });
    sheet.section("Valori", 70);
    sheet.row(
      ["Evasione", "Attacco", "Portata", "Danni"],
      [90, CONTENT - 290, 100, 100],
      { size: 8, bold: true },
    );
    sheet.row(
      [shown(companion.evasion), companion.attack || "-", companion.range || "-", companion.damage || "-"],
      [90, CONTENT - 290, 100, 100],
      { size: 10 },
    );
    sheet.y -= 6;
    sheet.track("Stress", companion.stress, MARGIN);
    sheet.section("Esperienze del compagno", 34);
    for (const experience of companion.experiences) {
      sheet.row([signed(experience.bonus), experience.name], [40, CONTENT - 40], { size: 10 });
    }
    sheet.section("Addestramento", 30);
    for (const name of companion.options) {
      const option = rules.data.options.find((o) => o.name === name);
      sheet.feature({ name, text: option?.text ?? "" }, "compagno");
    }
    if (rules.data.features.length) {
      sheet.section("Regole del compagno", 30);
      for (const feature of rules.data.features) sheet.feature(feature, "compagno");
    }
  }

  const forms = (derived.beastforms ?? []).map((slug) => find("beastform", slug));
  if (forms.length) {
    sheet.newPage("Forme bestiali");
    for (const form of forms) {
      if (!form) throw new Error("Voci di catalogo mancanti per la scheda Daggerheart.");
      sheet.section(`${form.name} (rango ${form.data.tier})`, 40);
      sheet.paragraph(form.data.examples, { size: 8, italic: true });
      for (const line of beastformLines(form)) sheet.paragraph(line, { size: 8.5 });
      sheet.y -= 3;
      for (const feature of form.data.features) sheet.paragraph(`${feature.name}: ${feature.text}`, { size: 8.5 });
    }
  }

  sheet.footers();
  return doc.save();
}
