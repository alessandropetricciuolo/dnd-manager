import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../../../app/campaigns/character-actions.ts", import.meta.url),
  "utf8",
);

test("i PDF delle schede sostituite o eliminate non vengono rimossi dallo Storage", () => {
  assert.equal(source.includes("remove([oldSheetPath])"), false);
  assert.equal(source.includes("remove([normalizedSheetPath])"), false);
  assert.equal(source.includes("remove([normalizedPrevPath])"), false);
});

test("restano le rimozioni dei caricamenti falliti", () => {
  assert.equal(source.includes("remove([sheet_file_path])"), true);
  assert.equal(source.includes("remove([newlyUploadedPath])"), true);
  assert.equal(source.includes("remove([path])"), true);
});
