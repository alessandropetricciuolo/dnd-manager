import { test } from "node:test";
import assert from "node:assert/strict";
import { allRows } from "../all-rows";

test("the graph returns more than a thousand rows or fails without a partial result", async () => {
  const rows = Array.from({ length: 1329 }, (_, i) => i);
  assert.deepEqual(await allRows(async (from, to) => ({ data: rows.slice(from, to + 1), error: null })), rows);
  await assert.rejects(allRows(async (from, to) => ({
    data: rows.slice(from, to + 1), error: from ? { message: "failed" } : null,
  })));
});
