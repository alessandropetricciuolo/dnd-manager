import test from "node:test";
import assert from "node:assert/strict";
import { requestKeyHeaders } from "../operation-origin";

test("requestKeyHeaders usa x-vercel-id della richiesta fornita", () => {
  assert.deepEqual(
    requestKeyHeaders(new Headers({ "x-vercel-id": "fra1::abc" })),
    { "x-bd-request": "fra1::abc" },
  );
});

test("requestKeyHeaders senza x-vercel-id restituisce un oggetto vuoto", () => {
  assert.deepEqual(requestKeyHeaders(new Headers()), {});
});

test("requestKeyHeaders fuori da una richiesta restituisce un oggetto vuoto senza errori", () => {
  assert.deepEqual(requestKeyHeaders(), {});
});
