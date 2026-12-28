"use server";

// Stampa di gruppo e carte fisiche Daggerheart (PG-01, PG-07, CAM-06): solo GM/Admin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { getDaggerheartCreationCatalog, listDaggerheartCharacters } from "@/app/campaigns/daggerheart-actions";
import { stockRows, type PrintCharacter } from "@/lib/daggerheart/cards";
import type { DhCatalog } from "@/lib/daggerheart/catalog";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { getRequestAuthContext } from "@/utils/supabase/request-auth-context";

type CharResult<T> = { success: true; data: T } | { success: false; error: string };

export type DaggerheartPrintData = {
  catalog: DhCatalog;
  characters: (PrintCharacter & { imageUrl: string | null })[];
  /** Personaggi con la scheda non leggibile: non compaiono in stampe e distinta. */
  unreadable: string[];
  /** Copie possedute dal GM che guarda, per carta. Senza voce vale 1. */
  owned: Record<string, number>;
  /** Le copie salvate non sono leggibili: la distinta usa 1 per tutte. */
  stockUnavailable: boolean;
};

/** Service role: chiamare solo dopo aver verificato i diritti di chi chiede. */
// `any`: `dh_card_stock` non è nei tipi generati del database.
const adminDb = () => createSupabaseAdminClient() as unknown as SupabaseClient<any, any, any>;

/** GM/Admin su campagna Daggerheart, con il catalogo. */
async function requirePrintAccess(campaignId: string) {
  const context = await getDaggerheartCreationCatalog(campaignId);
  if (!context.success) return { error: context.error } as const;
  const { user } = await getRequestAuthContext();
  if (!user) return { error: "Non autenticato." } as const;
  return { catalog: context.data.catalog, gmId: user.id } as const;
}

export async function getDaggerheartPrintData(campaignId: string): Promise<CharResult<DaggerheartPrintData>> {
  try {
    const auth = await requirePrintAccess(campaignId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const list = await listDaggerheartCharacters(campaignId);
    if (!list.success) return { success: false, error: list.error };
    const characters = list.data.characters
      .flatMap((c) => (c.sheet ? [{ id: c.id, name: c.name, imageUrl: c.imageUrl, sheet: c.sheet }] : []))
      .sort((a, b) => a.name.localeCompare(b.name, "it"));

    const stock = await adminDb().from("dh_card_stock").select("card_key, owned").eq("gm_id", auth.gmId);
    if (stock.error) console.error("[getDaggerheartPrintData]", stock.error);
    const rows = (stock.data ?? []) as { card_key: string; owned: number }[];
    return {
      success: true,
      data: {
        catalog: auth.catalog,
        characters,
        unreadable: list.data.characters.filter((c) => !c.sheet).map((c) => c.name),
        owned: Object.fromEntries(rows.map((r) => [r.card_key, r.owned])),
        stockUnavailable: !!stock.error,
      },
    };
  } catch (error) {
    console.error("[getDaggerheartPrintData]", error);
    return { success: false, error: "Operazione Daggerheart non riuscita. Riprova." };
  }
}

/** Salva le copie possedute del GM che sta guardando. */
export async function saveDaggerheartCardStock(
  campaignId: string,
  entries: { key: string; owned: number }[]
): Promise<CharResult<{ saved: number }>> {
  try {
    const auth = await requirePrintAccess(campaignId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const rows = stockRows(auth.catalog, entries);
    if (!rows) return { success: false, error: "Le copie vanno da 0 a 99, solo per carte del catalogo." };
    if (rows.length) {
      const updatedAt = new Date().toISOString();
      const { error } = await adminDb()
        .from("dh_card_stock")
        .upsert(
          rows.map((row) => ({ ...row, gm_id: auth.gmId, updated_at: updatedAt })),
          { onConflict: "gm_id,card_key" }
        );
      if (error) {
        console.error("[saveDaggerheartCardStock]", error);
        return { success: false, error: "Salvataggio delle copie non riuscito. Riprova." };
      }
    }
    revalidatePath(`/campaigns/${campaignId}/daggerheart/cards`);
    return { success: true, data: { saved: rows.length } };
  } catch (error) {
    console.error("[saveDaggerheartCardStock]", error);
    return { success: false, error: "Salvataggio delle copie non riuscito. Riprova." };
  }
}
