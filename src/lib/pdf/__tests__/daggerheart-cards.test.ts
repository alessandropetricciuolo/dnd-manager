// Solo dati inventati (vedi fixture).
import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { PDFArray, PDFDocument, PDFRawStream } from "pdf-lib";
import { cardReport } from "@/lib/daggerheart/cards";
import { derive } from "@/lib/daggerheart/derive";
import { catalog, level1 } from "@/lib/daggerheart/__tests__/fixture";
import { renderDaggerheartCardList } from "@/lib/pdf/daggerheart-cards";

test("distinta GM: mancanze, alternative, elenco per persona e per mazzo", async () => {
  const characters = [level1(), level1({ name: "Ada di Prova" })].map((choices, i) => {
    const { derived } = derive(catalog, choices);
    assert.ok(derived);
    return { id: String(i), name: choices.name, sheet: { mode: "guided" as const, guided: choices, choices, derived } };
  });
  const bytes = await renderDaggerheartCardList(cardReport(catalog, characters, {}));
  const doc = await PDFDocument.load(bytes);
  const text = doc.getPages().flatMap((page) => {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
    return streams.flatMap((stream) => {
      assert.ok(stream instanceof PDFRawStream);
      const source = inflateSync(Buffer.from(stream.contents)).toString("latin1");
      return Array.from(source.matchAll(/<([0-9A-F]*)> Tj/g), (m) => Buffer.from(m[1], "hex").toString("latin1"));
    });
  }).join(" ");
  for (const expected of [
    "Distinta carte", "Mancanze", "Alternative per Zeno di Prova", "Per persona", "Per mazzo", "Dominio Rosso",
    "Ada di Prova", "Carta rosso 1.1", "Dotazione",
  ]) assert.ok(text.includes(expected), expected);
  assert.ok(!text.includes("scheda del personaggio"));
});
