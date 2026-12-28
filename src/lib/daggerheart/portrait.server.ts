// Solo server: ritratto di un PG per il PDF. Si scarica soltanto ciò che l'app ha caricato nel proprio
// archivio (`/api/tg-image/<file>`), mai un indirizzo arbitrario. Ogni problema restituisce `null`:
// il PDF si stampa comunque.

export type Portrait = { bytes: Uint8Array; type: "png" | "jpg" };

const STORED = /^\/api\/tg-image\/([^/?#]+)$/;
const FILE_ID = /^[A-Za-z0-9_-]{1,200}$/;
const FILE_PATH = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.[A-Za-z0-9]+$/;
const MAX_BYTES = 5 * 1024 * 1024;
/** Lato massimo di un PNG: oltre, decodificarlo costerebbe troppa memoria. */
const MAX_SIDE = 4096;

function fileId(imageUrl: string | null): string | null {
  const encoded = imageUrl?.match(STORED)?.[1];
  if (!encoded) return null;
  try {
    const id = decodeURIComponent(encoded);
    return FILE_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Solo PNG e JPEG: gli unici formati che il PDF sa incorporare. */
function sniff(bytes: Buffer): Portrait["type"] | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    if (bytes.length < 24 || bytes.readUInt32BE(16) > MAX_SIDE || bytes.readUInt32BE(20) > MAX_SIDE) return null;
    return "png";
  }
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "jpg" : null;
}

/** Legge la risposta a pezzi e si ferma appena supera il limite. */
async function readLimited(response: Response, maxBytes: number): Promise<Buffer | null> {
  if (!response.body || Number(response.headers.get("content-length") ?? 0) > maxBytes) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

export async function loadPortrait(
  imageUrl: string | null,
  {
    token = process.env.TELEGRAM_BOT_TOKEN ?? "",
    fetchImpl = fetch,
    maxBytes = MAX_BYTES,
    timeoutMs = 8000,
  }: { token?: string; fetchImpl?: typeof fetch; maxBytes?: number; timeoutMs?: number } = {}
): Promise<Portrait | null> {
  const id = fileId(imageUrl);
  if (!id || !token.trim()) return null;
  try {
    const options: RequestInit = { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeoutMs) };
    const info = (await (
      await fetchImpl(`https://api.telegram.org/bot${token.trim()}/getFile?file_id=${id}`, options)
    ).json()) as { ok?: boolean; result?: { file_path?: string } };
    const path = info.ok ? info.result?.file_path : undefined;
    if (!path || !FILE_PATH.test(path)) return null;
    const response = await fetchImpl(`https://api.telegram.org/file/bot${token.trim()}/${path}`, options);
    if (!response.ok) return null;
    const bytes = await readLimited(response, maxBytes);
    const type = bytes && sniff(bytes);
    return bytes && type ? { bytes, type } : null;
  } catch {
    // L'errore di rete conterrebbe l'indirizzo col token: non si registra.
    console.error("[daggerheart-portrait] ritratto non disponibile");
    return null;
  }
}
