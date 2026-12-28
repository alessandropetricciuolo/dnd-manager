import assert from "node:assert/strict";
import test from "node:test";
import { loadPortrait } from "../portrait.server";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpBXwAAAABJRU5ErkJggg==",
  "base64",
);
const URL_OK = "/api/tg-image/abc_DEF-123";

function fakeFetch(file: Buffer | Error, filePath = "photos/file_1.jpg") {
  const calls: string[] = [];
  const impl = (async (url: unknown) => {
    calls.push(String(url));
    if (String(url).includes("getFile")) return Response.json({ ok: true, result: { file_path: filePath } });
    if (file instanceof Error) throw file;
    return new Response(new Uint8Array(file));
  }) as typeof fetch;
  return { calls, impl };
}

test("scarica il ritratto salvato dall'app, riconoscendo il formato dai byte", async () => {
  const { calls, impl } = fakeFetch(PNG);
  const portrait = await loadPortrait(URL_OK, { token: "t0k", fetchImpl: impl });
  assert.equal(portrait?.type, "png");
  assert.deepEqual(Buffer.from(portrait!.bytes), PNG);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((url) => url.startsWith("https://api.telegram.org/")));
});

test("nessuna richiesta per indirizzi che non sono ritratti dell'app", async () => {
  const { calls, impl } = fakeFetch(PNG);
  for (const url of [
    null, "", "https://example.org/a.png", "http://169.254.169.254/", "//example.org/api/tg-image/abc",
    "/api/tg-file/abc", "/api/tg-image/", "/api/tg-image/a/b", "/api/tg-image/abc?x=1",
    "/api/tg-image/..%2F..%2Fsecret", "/api/tg-image/%E0%A4%A",
  ]) assert.equal(await loadPortrait(url, { token: "t0k", fetchImpl: impl }), null, String(url));
  assert.equal(calls.length, 0);
});

test("senza token, file troppo grande, formato non stampabile o errore di rete: null senza eccezioni", async () => {
  const webp = Buffer.from("RIFF0000WEBPVP8 ");
  const huge = Buffer.from(PNG);
  huge.writeUInt32BE(20000, 16);
  const cases: [Buffer | Error, object][] = [
    [PNG, { token: "" }],
    [PNG, { maxBytes: PNG.length - 1 }],
    [webp, {}],
    [huge, {}],
    [new Error("rete"), {}],
  ];
  for (const [file, options] of cases) {
    const { impl } = fakeFetch(file);
    assert.equal(await loadPortrait(URL_OK, { token: "t0k", fetchImpl: impl, ...options }), null);
  }
});

test("rifiuta percorsi di Telegram anomali", async () => {
  const { calls, impl } = fakeFetch(PNG, "../../bot/getMe");
  assert.equal(await loadPortrait(URL_OK, { token: "t0k", fetchImpl: impl }), null);
  assert.equal(calls.length, 1);
});
