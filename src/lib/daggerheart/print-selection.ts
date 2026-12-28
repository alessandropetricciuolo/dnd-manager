export const DH_PRINT_LIMIT = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Campagna e personaggi richiesti da una stampa (`?campaignId=…&pg=…&pg=…`); `null` se non validi. */
export function parsePrintRequest(url: string): { campaignId: string; ids: string[] } | null {
  const params = new URL(url).searchParams;
  const campaignId = params.get("campaignId") ?? "";
  const ids = Array.from(new Set(params.getAll("pg")));
  if (!UUID.test(campaignId) || !ids.length || ids.length > DH_PRINT_LIMIT || !ids.every((id) => UUID.test(id))) return null;
  return { campaignId, ids };
}
