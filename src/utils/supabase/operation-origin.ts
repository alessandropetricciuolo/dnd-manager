import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";
// Internal Next API: in Next 15 this module moves, so update the import when upgrading.
import { staticGenerationAsyncStorage } from "next/dist/client/components/static-generation-async-storage.external";

const origin = new AsyncLocalStorage<"command_center">();

export function withCommandCenterOrigin<T>(run: () => Promise<T>) {
  return origin.run("command_center", run);
}

export function webOperationOrigin() {
  return origin.getStore() ?? "web";
}

/**
 * Identificativo della richiesta, letto da `x-vercel-id`, per raggruppare
 * le scritture di una stessa richiesta nel database.
 * Senza `source` legge `headers()`; fuori da una richiesta restituisce `{}`.
 */
export function requestKeyHeaders(
  source?: Pick<Headers, "get">,
): { "x-bd-request"?: string } {
  const requestHeaders = source ?? readCurrentHeaders();
  const requestId = requestHeaders?.get("x-vercel-id")?.trim();
  return requestId ? { "x-bd-request": requestId } : {};
}

function readCurrentHeaders(): Pick<Headers, "get"> | undefined {
  // Durante la generazione statica (ISR) headers() imposta revalidate=0 anche
  // se l'errore viene catturato: in quel caso non leggerlo.
  if (staticGenerationAsyncStorage.getStore()?.isStaticGeneration) return undefined;
  try {
    return headers();
  } catch {
    return undefined;
  }
}
