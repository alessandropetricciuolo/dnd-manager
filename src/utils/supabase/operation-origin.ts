import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";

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
  try {
    return headers();
  } catch {
    return undefined;
  }
}
