// Solo dati inventati: la fixture non proviene da alcun manuale.
import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { usedEntries } from "@/lib/daggerheart/access";
import { catalog, level1, level5, lv2, lv3, lv4, lv5, upTo } from "@/lib/daggerheart/__tests__/fixture";
import type { DhChoices } from "@/lib/daggerheart/choices";
import { derive } from "@/lib/daggerheart/derive";
import { emptyManual, manualView, type DhManual } from "@/lib/daggerheart/manual";
import { renderDaggerheartGroup, renderDaggerheartSheet, type DaggerheartSheetPdfInput } from "@/lib/pdf/daggerheart-sheet";

async function render(choices: DhChoices) {
  const { derived } = derive(catalog, choices);
  assert.ok(derived);
  const entries = usedEntries(catalog, choices, derived);
  assert.ok(entries);
  return read(await renderDaggerheartSheet({ choices, derived, entries }));
}

async function renderManual(manual: DhManual) {
  const { choices, derived } = manualView(catalog, manual);
  const entries = usedEntries(catalog, choices, derived);
  assert.ok(entries);
  return read(await renderDaggerheartSheet({ choices, derived, entries, manual }));
}

async function read(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  // Testo delle pagine: pdf-lib scrive ogni riga come stringa esadecimale seguita da Tj.
  const text = doc.getPages().flatMap((page) => {
    const contents = page.node.Contents();
    if (!contents) return []; // pagina bianca fra due personaggi
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
    return streams.flatMap((stream) => {
      assert.ok(stream instanceof PDFRawStream);
      const source = inflateSync(Buffer.from(stream.contents)).toString("latin1");
      return Array.from(source.matchAll(/<([0-9A-F]*)> Tj/g), (m) => Buffer.from(m[1], "hex").toString("latin1"));
    });
  }).join(" ");
  return { pages: doc.getPageCount(), text };
}

test("due pagine per PG base", async () => {
  const { pages, text } = await render(level1());
  assert.equal(pages, 2);
  for (const expected of ["Zeno di Prova", "Foglio tavolo", "Foglio preparazione", "Colpo finto", "Carta rosso 1.1"]) {
    assert.ok(text.includes(expected), expected);
  }
  // Delle carte dominio si stampano nome, livello e costo, non il testo.
  assert.ok(!text.includes("Testo finto. Carta"));
});

test("PG di livello 5 con riserva", async () => {
  const { text } = await render(level5());
  for (const expected of ["Specializzazione", "Spec finta", "Riserva", "Cantare"]) assert.ok(text.includes(expected), expected);
  assert.ok(!text.includes("Maestria finta"));
});

test("testi lunghi e nomi accentati aggiungono pagine senza errori", async () => {
  const long = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i}`).join(" ");
  const { pages, text } = await render(
    level1({
      name: "Éowÿn Àè’ìòù “la Lunghissima” di Valle Profonda e delle Sette Colline Ventose 🐉",
      experiences: [long("esperienza", 9), "Ω≈ç" + "x".repeat(90)],
      description: long("aspetto", 300),
      background: long("storia", 390),
      bonds: `${long("legame", 300)}\n\n\tfine-legami`,
    })
  );
  assert.ok(pages > 2);
  for (const expected of ["Éowÿn", "Ventose", "esperienza8", "aspetto299", "storia389", "legame299", "fine-legami"]) {
    assert.ok(text.includes(expected), expected);
  }
  assert.equal(text.split("x").length - 1 >= 90, true);
});

test("multiclasse, tratto da Incantatore e forme bestiali", async () => {
  const multi = { type: "multiclass", classSlug: "beta", domain: "verde", subclassSlug: "beta-uno" } as const;
  const mc = await render(upTo(5, { levelUps: [lv2, lv3, lv4, { ...lv5, advancements: [multi], newCard: "verde-3-1" }] }));
  for (const expected of ["Classe beta", "Sottoclasse beta-uno", "Tempra beta", "Incantatore: Presenza"]) {
    assert.ok(mc.text.includes(expected), expected);
  }
  assert.ok(!mc.text.includes("Spinta beta"));
  const druid = await render(level1({ classSlug: "delta", subclassSlug: "delta-uno", cards: ["giallo-1-1", "verde-1-1"] }));
  for (const expected of ["Forme bestiali", "Forma Topo", "Fragile finta", "Incantatore: Istinto"]) {
    assert.ok(druid.text.includes(expected), expected);
  }
  assert.ok(!druid.text.includes("Forma Mitica"));
});

test("compagno e rango 4", async () => {
  const { text } = await render(
    upTo(10, {
      subclassSlug: "alfa-compagno",
      companion: {
        name: "Briciola", attack: "Morso finto", experiences: ["Fiutare", "Scavare"],
        newExperiences: ["Saltare", "Nuotare", "Volteggiare"],
        picks: [2, 3, 4, 5, 5, 6, 7, 8, 8, 8, 9, 10].map((level) => ({ level, option: "conforto" })),
      },
    }),
  );
  for (const expected of ["Briciola", "Morso finto", "Volteggiare", "Conforto finto", "Regola finta", "Rango 4"]) {
    assert.ok(text.includes(expected), expected);
  }
});

test("scheda trascritta appena iniziata: i dati mancanti non diventano zero", async () => {
  const { pages, text } = await renderManual({ ...emptyManual(), name: "Nila di Prova", classSlug: "alfa", level: 6 });
  assert.ok(pages >= 2);
  for (const expected of ["Nila di Prova", "Classe alfa", "non compilat"]) assert.ok(text.includes(expected), expected);
  assert.ok(!text.includes("sotto 0"));
});

test("scheda trascritta: valori, arma a mano, armatura a mano, oro, avanzamenti e appunti", async () => {
  const { text } = await renderManual({
    ...emptyManual(),
    name: "Nila di Prova",
    classSlug: "alfa",
    level: 6,
    hp: 7,
    armorName: "Gilet della nonna",
    weapons: [{ slot: "primary", slug: "", name: "Pugnale di famiglia", trait: null, range: "", damage: "2d6+1", burden: null }],
    gold: { handfuls: 4, bags: 0, chests: null },
    current: { hpMarked: 3, stressMarked: null, armorMarked: null, hope: 1 },
    cards: [{ slug: "rosso-2-1", place: "vault" }],
    advancements: "Due PF in più",
    notes: "Appunto di prova",
  });
  for (const expected of [
    "Gilet della nonna", "Pugnale di famiglia", "2d6+1", "Manciate: 4", "Borse: 0", "Due PF in più", "Appunto di prova",
    "segnate: 3", "Carta rosso 2.1", "Riserva",
  ]) assert.ok(text.includes(expected), expected);
});

const PORTRAIT = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpBXwAAAABJRU5ErkJggg==",
  "base64",
);

function input(choices: DhChoices = level1()): DaggerheartSheetPdfInput {
  const { derived } = derive(catalog, choices);
  assert.ok(derived);
  const entries = usedEntries(catalog, choices, derived);
  assert.ok(entries);
  return { choices, derived, entries };
}

async function images(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.context.enumerateIndirectObjects().filter(
    ([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")
  ).length;
}

test("ritratto nel PDF, facoltativo; un file rovinato non blocca la stampa", async () => {
  assert.equal(await images(await renderDaggerheartSheet(input())), 0);
  const withPortrait = await renderDaggerheartSheet({ ...input(), portrait: { bytes: PORTRAIT, type: "png" } });
  assert.ok((await images(withPortrait)) >= 1);
  assert.ok((await read(withPortrait)).text.includes("Zeno di Prova"));
  for (const type of ["png", "jpg"] as const) {
    const broken = await renderDaggerheartSheet({ ...input(), portrait: { bytes: Buffer.from("rotto"), type } });
    assert.equal(await images(broken), 0);
  }
});

test("stampa di gruppo: un solo PDF, ogni personaggio comincia su un foglio nuovo anche in fronte-retro", async () => {
  const long = level1({ name: "Ada di Prova", description: "parola ".repeat(550) });
  const single = await read(await renderDaggerheartSheet(input(long)));
  assert.equal(single.pages % 2, 1, "serve un personaggio con pagine dispari");
  const group = await read(await renderDaggerheartGroup([input(long), input()]));
  assert.equal(group.pages, single.pages + 1 + 2);
  for (const expected of ["Ada di Prova", "Zeno di Prova"]) assert.ok(group.text.includes(expected), expected);
});
