/**
 * Importa le voci Daggerheart da una cartella locale (esclusa da Git) in `dh_catalog_entries`.
 *
 * Uso:
 *   npx tsx --env-file=.env.local scripts/import-daggerheart-catalog.ts daggerheart-data --version <v> [--dry-run]
 *
 * Ogni file *.json è un array di voci (`DhEntry`). Rieseguire la stessa versione aggiorna le voci senza doppioni;
 * le voci tolte dai file restano: per rimuoverle importare una versione nuova.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { dhEntrySchema, type DhEntry } from "../src/lib/daggerheart/catalog";

const PRODUCTION_REF = "wgygueccztselxysletl";

export function assertImportTarget(url: string): void {
  if (url.includes(PRODUCTION_REF)) {
    throw new Error("Importazione rifiutata: l'URL punta al progetto Supabase di produzione.");
  }
}

export async function readCatalogDir(dir: string): Promise<DhEntry[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  if (!files.length) throw new Error(`Nessun file .json in ${dir}`);

  const entries: DhEntry[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    let items: unknown;
    try {
      items = JSON.parse(await readFile(path.join(dir, file), "utf8"));
    } catch (error) {
      throw new Error(`${file}: JSON non valido (${(error as Error).message})`);
    }
    if (!Array.isArray(items)) throw new Error(`${file}: deve contenere un array di voci`);

    items.forEach((item, index) => {
      const slug = (item as { slug?: unknown } | null)?.slug;
      const where = `${file}, voce ${index + 1} (${typeof slug === "string" ? slug : "senza slug"})`;
      const parsed = dhEntrySchema.safeParse(item);
      if (!parsed.success) {
        const issues = parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ");
        throw new Error(`${where}: ${issues}`);
      }
      const key = `${parsed.data.kind}/${parsed.data.slug}`;
      if (seen.has(key)) throw new Error(`${where}: doppione di ${key}`);
      seen.add(key);
      entries.push(parsed.data);
    });
  }
  return entries;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { version: { type: "string" }, "dry-run": { type: "boolean", default: false } },
  });
  const [dir] = positionals;
  const version = values.version?.trim();
  if (!dir || !version) {
    throw new Error("Uso: import-daggerheart-catalog.ts <cartella> --version <v> [--dry-run]");
  }

  const entries = await readCatalogDir(dir);
  if (values["dry-run"]) {
    console.log(`Verifica riuscita: ${entries.length} voci valide, nessuna scrittura.`);
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Mancano NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
  assertImportTarget(url);

  // Un solo upsert: o entrano tutte le voci o nessuna, con la stessa data di importazione.
  const imported_at = new Date().toISOString();
  const { error } = await createClient(url, key, { auth: { persistSession: false } })
    .from("dh_catalog_entries")
    .upsert(
      entries.map((entry) => ({ version, imported_at, ...entry })),
      { onConflict: "version,kind,slug" },
    );
  if (error) throw new Error(`Importazione fallita: ${error.message}`);
  console.log(`Importate ${entries.length} voci, versione ${version}.`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
