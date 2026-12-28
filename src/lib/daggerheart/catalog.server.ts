// Solo server: il catalogo è leggibile con la service role. Non importare da componenti client.
import type { SupabaseClient } from "@supabase/supabase-js";
import { dhEntrySchema, type DhCatalog } from "./catalog";

// Limite di righe per risposta dell'API Supabase.
const PAGE_SIZE = 1000;

/** Ultima versione importata del catalogo; `null` se non è stato importato nulla. */
// `any`: la tabella non è nei tipi generati del database.
export async function loadDhCatalog(admin: SupabaseClient<any, any, any>): Promise<DhCatalog | null> {
  const latest = await admin
    .from("dh_catalog_entries")
    .select("version")
    .order("imported_at", { ascending: false })
    .limit(1);
  if (latest.error) throw new Error(`Lettura del catalogo Daggerheart fallita: ${latest.error.message}`);
  const version: string | undefined = latest.data?.[0]?.version;
  if (version === undefined) return null;

  const catalog: DhCatalog = { version, entries: [] };
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("dh_catalog_entries")
      .select("kind, slug, name, page, data")
      .eq("version", version)
      .order("kind")
      .order("slug")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Lettura del catalogo Daggerheart fallita: ${error.message}`);
    for (const { kind, slug, name, page, data: body } of data ?? []) {
      const parsed = dhEntrySchema.safeParse({ kind, slug, name, page, data: body });
      if (!parsed.success) throw new Error(`Voce del catalogo Daggerheart non valida: ${kind}/${slug}`);
      catalog.entries.push(parsed.data);
    }
    if ((data?.length ?? 0) < PAGE_SIZE) return catalog;
  }
}
