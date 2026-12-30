import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../../../app/campaigns/wiki-video-actions.ts", import.meta.url),
  "utf8",
);

test("i video rimossi da una voce Wiki restano nello storage", () => {
  const removal = source.slice(source.indexOf("export async function removeWikiVideo"));
  assert.equal(removal.includes("DeleteObjectCommand"), false);
});

test("resta la rimozione dei caricamenti abbandonati", () => {
  const discard = source.slice(
    source.indexOf("export async function discardWikiVideoUpload"),
    source.indexOf("export async function removeWikiVideo"),
  );
  assert.equal(discard.includes("DeleteObjectCommand"), true);
});
