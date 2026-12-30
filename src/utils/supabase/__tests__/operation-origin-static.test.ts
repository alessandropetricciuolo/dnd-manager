import { AsyncLocalStorage } from "node:async_hooks";
import test from "node:test";
import assert from "node:assert/strict";

// Next crea lo storage della generazione statica solo se AsyncLocalStorage è
// già disponibile globalmente al caricamento del modulo: va impostato prima
// dell'import dinamico (come avviene nel runtime del server Next).
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;

test("requestKeyHeaders durante la generazione statica non legge headers e non cambia revalidate", async () => {
  const { staticGenerationAsyncStorage } = await import(
    "next/dist/client/components/static-generation-async-storage.external"
  );
  const { requestKeyHeaders } = await import("../operation-origin");
  const store = { isStaticGeneration: true, urlPathname: "/", revalidate: 300 };
  const result = await staticGenerationAsyncStorage.run(store as never, async () =>
    requestKeyHeaders(),
  );
  assert.deepEqual(result, {});
  assert.equal(store.revalidate, 300);
});
