// Distinta delle carte fisiche per il GM (CAM-06, PG-01): mancanze, per persona e per mazzo. Va tenuta
// separata dalle schede dei giocatori; stesso stile in bianco e nero (docs/STILE_DAGGERHEART.md).
import type { CardPlace, CardReport } from "@/lib/daggerheart/cards";
import { createSheet } from "@/lib/pdf/daggerheart-sheet";

export const PLACE_LABELS: Record<CardPlace, string> = { character: "Personaggio", loadout: "Dotazione", vault: "Riserva" };

const MARGIN = 36;
const CONTENT = 595.28 - MARGIN * 2;

export async function renderDaggerheartCardList(report: CardReport): Promise<Uint8Array> {
  const { doc, sheet } = await createSheet("Distinta carte Daggerheart", "Distinta carte");

  sheet.newPage("Distinta carte");
  sheet.paragraph(`Distinta carte - riservata al Master. Presenti: ${report.people.map((p) => p.name).join(", ")}.`);

  const short = report.rows.filter((row) => row.missing > 0);
  sheet.section("Mancanze", 40);
  if (!short.length) sheet.paragraph("Nessuna carta mancante con le copie indicate.");
  for (const row of short) {
    sheet.ensure(40);
    sheet.paragraph(`${row.name} (${row.deck}): servono ${row.holders.length}, possedute ${row.owned}, mancano ${row.missing}`, { bold: true });
    sheet.paragraph(`Richiesta da: ${row.holders.map((h) => `${h.name} (${PLACE_LABELS[h.place]})`).join(", ")}.`);
    for (const { holderName, cards } of row.alternatives) {
      const names = cards.map((c) => `${c.name} (${c.domain}, liv. ${c.level})`).join("; ");
      sheet.paragraph(`Alternative per ${holderName}: ${names || "nessuna con una copia libera"}.`, { size: 8.5, italic: true });
    }
    sheet.y -= 5;
  }

  const personWidths = [24, 249, 160, CONTENT - 433];
  sheet.section("Per persona", 60);
  for (const person of report.people) {
    sheet.ensure(60);
    sheet.y -= 4;
    sheet.paragraph(person.name, { size: 11, serif: true });
    sheet.row(["", "Carta", "Mazzo", "Dove"], personWidths, { size: 8, bold: true });
    for (const card of person.cards) {
      sheet.ensure(20);
      sheet.diamond(MARGIN + 8, sheet.y - 8, 5, false);
      sheet.row(["", card.missing ? `${card.name} - non basta per tutti` : card.name, card.deck, PLACE_LABELS[card.place]], personWidths);
    }
    if (person.removed.length) sheet.paragraph(`Rimosse, da non consegnare: ${person.removed.join(", ")}.`, { size: 8.5, italic: true });
  }

  const deckWidths = [210, 70, CONTENT - 280];
  sheet.section("Per mazzo", 60);
  for (const deck of Array.from(new Set(report.rows.map((r) => r.deck)))) {
    sheet.ensure(50);
    sheet.y -= 4;
    sheet.paragraph(deck, { size: 11, serif: true });
    sheet.row(["Carta", "Copie", "A chi"], deckWidths, { size: 8, bold: true });
    for (const row of report.rows.filter((r) => r.deck === deck)) {
      sheet.row(
        [row.name, `${row.holders.length} di ${row.owned}`, row.holders.map((h) => `${h.name} (${PLACE_LABELS[h.place]})`).join(", ")],
        deckWidths
      );
    }
  }

  sheet.footers("Daggerheart - distinta carte del Master");
  return doc.save();
}
