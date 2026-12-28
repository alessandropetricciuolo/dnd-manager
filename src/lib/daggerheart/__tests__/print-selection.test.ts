import assert from "node:assert/strict";
import test from "node:test";
import { parsePrintRequest } from "../print-selection";

const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;
const url = (ids: string[], campaign = id(0)) =>
  `https://x.test/api?campaignId=${campaign}${ids.map((i) => `&pg=${i}`).join("")}`;

test("stampa: serve almeno un personaggio selezionato, fino a 30, senza doppioni", () => {
  assert.deepEqual(parsePrintRequest(url([id(1), id(2), id(1)])), { campaignId: id(0), ids: [id(1), id(2)] });
  for (const bad of [url([]), url(["x"]), url([id(1)], "x"), url(Array.from({ length: 31 }, (_, i) => id(i + 1)))]) {
    assert.equal(parsePrintRequest(bad), null);
  }
});
