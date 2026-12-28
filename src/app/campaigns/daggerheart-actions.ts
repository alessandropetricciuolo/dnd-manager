"use server";

import { revalidatePath } from "next/cache";
import {
  buildDhCharacterRow,
  buildDhManualRow,
  canReadDhCharacter,
  DH_CATALOG_INCOMPLETE_ERROR,
  DH_CATALOG_MISSING_ERROR,
  DH_INVALID_SHEET_ERROR,
  isDaggerheartSnapshot,
  readDhSheet,
  usedEntries,
  type DhSheetData,
} from "@/lib/daggerheart/access";
import type { DhCatalog, DhEntry } from "@/lib/daggerheart/catalog";
import { loadDhCatalog } from "@/lib/daggerheart/catalog.server";
import type { DhChoices } from "@/lib/daggerheart/choices";
import { cardDemand, type SheetChoices, type SheetDerived } from "@/lib/daggerheart/derive";
import type { DhManual } from "@/lib/daggerheart/manual";
import { nextMonotonicTimestamp } from "@/lib/character-sheet-mutations";
import { isDaggerheart } from "@/lib/game-system";
import { uploadToTelegram } from "@/lib/telegram-storage";
import type { Json } from "@/types/database.types";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { getRequestAuthContext } from "@/utils/supabase/request-auth-context";

type CharResult<T> = { success: true; data: T } | { success: false; error: string };

export type DaggerheartSheet = {
  id: string;
  campaignId: string;
  imageUrl: string | null;
  choices: SheetChoices;
  derived: SheetDerived;
  entries: DhEntry[];
  /** Presente per le schede trascritte a mano (Long). */
  manual?: DhManual;
};

export type DaggerheartCharacterSummary = {
  id: string;
  name: string;
  level: number;
  characterClass: string | null;
  classSubclass: string | null;
  imageUrl: string | null;
  assignedTo: string | null;
  /** Serve a rifiutare una modifica partita da una versione superata. */
  updatedAt: string;
  /** `null` se la scheda salvata non è leggibile. */
  sheet: DhSheetData | null;
};

export type DaggerheartCharacterList = {
  characters: DaggerheartCharacterSummary[];
  /** Carte fisiche richieste dal gruppo: sempre vuoto per il giocatore. */
  cards: { slug: string; name: string; owners: string[] }[];
};

const CHARACTER_COLUMNS =
  "id, campaign_id, name, level, character_class, class_subclass, image_url, assigned_to, rules_snapshot, updated_at";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

async function getViewer() {
  const { supabase, user, profile } = await getRequestAuthContext();
  if (!user) return null;
  return { supabase, userId: user.id, isGmOrAdmin: profile?.role === "gm" || profile?.role === "admin" };
}

/** Service role: chiamare solo dopo aver verificato i diritti di chi chiede. */
const readCatalog = () => loadDhCatalog(createSupabaseAdminClient());

/** GM/Admin su campagna Daggerheart. */
async function requireDhMaster(campaignId: string) {
  const viewer = await getViewer();
  if (!viewer) return { error: "Non autenticato." } as const;
  if (!viewer.isGmOrAdmin) return { error: "Solo il Master può creare o modificare personaggi." } as const;
  const { data: campaign } = await viewer.supabase
    .from("campaigns")
    .select("game_system_id, type")
    .eq("id", campaignId)
    .maybeSingle();
  if (!campaign) return { error: "Campagna non trovata." } as const;
  const { game_system_id: systemId, type } = campaign as { game_system_id?: string | null; type?: string | null };
  if (!isDaggerheart(systemId)) return { error: "Questa campagna non usa Daggerheart." } as const;
  /** Nelle Long i nuovi personaggi si trascrivono dalla scheda cartacea; altrove si creano guidati. */
  return { viewer, isLong: type === "long" } as const;
}

function failure(context: string, error: unknown): { success: false; error: string } {
  console.error(`[${context}]`, error);
  return { success: false, error: "Operazione Daggerheart non riuscita. Riprova." };
}

export async function getDaggerheartCreationCatalog(
  campaignId: string
): Promise<CharResult<{ catalog: DhCatalog; manualEntry: boolean }>> {
  try {
    const auth = await requireDhMaster(campaignId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const catalog = await readCatalog();
    if (!catalog) return { success: false, error: DH_CATALOG_MISSING_ERROR };
    return { success: true, data: { catalog, manualEntry: auth.isLong } };
  } catch (error) {
    return failure("getDaggerheartCreationCatalog", error);
  }
}

type BuiltRow = ReturnType<typeof buildDhCharacterRow> | ReturnType<typeof buildDhManualRow>;

/**
 * Scrittura comune a creazione guidata e trascrizione, dopo il controllo di GM/Admin. La modalità di un PG
 * esistente non cambia; quella di un PG nuovo dipende dal formato della campagna.
 */
async function writeDhCharacter(
  context: string,
  campaignId: string,
  input: { characterId?: string; baseUpdatedAt?: string },
  mode: DhSheetData["mode"],
  build: (catalog: DhCatalog | null) => BuiltRow,
  portrait?: FormData
): Promise<CharResult<{ id: string }>> {
  try {
    const auth = await requireDhMaster(campaignId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const { supabase } = auth.viewer;

    let previousUpdatedAt: string | null = null;
    if (input.characterId) {
      const { data: existing } = await supabase
        .from("campaign_characters")
        .select("rules_snapshot, updated_at")
        .eq("id", input.characterId)
        .eq("campaign_id", campaignId)
        .maybeSingle();
      if (!existing || !isDaggerheartSnapshot(existing.rules_snapshot)) {
        return { success: false, error: "Personaggio non trovato." };
      }
      const current = (existing.rules_snapshot as { mode?: unknown }).mode === "manual" ? "manual" : "guided";
      if (current !== mode) {
        return { success: false, error: "Questa scheda si modifica con l'altro percorso. Ricarica la pagina." };
      }
      // Il confronto prima/dopo vale solo per la versione che il GM ha davanti.
      if (input.baseUpdatedAt && input.baseUpdatedAt !== existing.updated_at) {
        return { success: false, error: "Il personaggio è stato aggiornato altrove. Ricarica e riprova." };
      }
      previousUpdatedAt = existing.updated_at;
    } else if (auth.isLong !== (mode === "manual")) {
      return {
        success: false,
        error: auth.isLong
          ? "Nelle campagne Long il personaggio si trascrive dalla scheda cartacea."
          : "La trascrizione manuale è disponibile solo nelle campagne Long.",
      };
    }

    const built = build(await readCatalog());
    if (!built.ok) return { success: false, error: built.error };

    const image = portrait?.get("image");
    let imagePatch: { image_url?: string } = {};
    if (image instanceof File && image.size > 0) {
      if (!IMAGE_TYPES.includes(image.type)) {
        return { success: false, error: "Formato immagine non supportato. Usa JPG, PNG, WebP o GIF." };
      }
      const fileId = await uploadToTelegram(image);
      imagePatch = { image_url: `/api/tg-image/${encodeURIComponent(fileId)}` };
    }

    const values = { ...built.row, ...imagePatch, rules_snapshot: built.row.rules_snapshot as unknown as Json };
    let id: string;
    if (input.characterId && previousUpdatedAt) {
      const { data, error } = await supabase
        .from("campaign_characters")
        .update({ ...values, updated_at: nextMonotonicTimestamp(previousUpdatedAt) })
        .eq("id", input.characterId)
        .eq("updated_at", previousUpdatedAt)
        .select("id")
        .maybeSingle();
      if (error) return failure(context, error);
      if (!data) return { success: false, error: "Il personaggio è stato aggiornato altrove. Ricarica e riprova." };
      id = data.id;
    } else {
      const { data, error } = await supabase
        .from("campaign_characters")
        .insert({ ...values, campaign_id: campaignId, assigned_to: null })
        .select("id")
        .single();
      if (error) return failure(context, error);
      id = data.id;
    }

    revalidatePath(`/campaigns/${campaignId}`);
    return { success: true, data: { id } };
  } catch (error) {
    return failure(context, error);
  }
}

/**
 * Crea (senza `characterId`) o aggiorna un PG Daggerheart guidato (One Shot e Quest). Solo GM/Admin.
 * `portrait`: FormData facoltativo con il file nel campo `image`; senza, il ritratto resta com'è.
 */
export async function saveDaggerheartCharacter(
  campaignId: string,
  input: { characterId?: string; choices: DhChoices },
  portrait?: FormData
): Promise<CharResult<{ id: string }>> {
  return writeDhCharacter(
    "saveDaggerheartCharacter", campaignId, { characterId: input?.characterId }, "guided",
    (catalog) => buildDhCharacterRow(catalog, input?.choices), portrait
  );
}

/** Trascrizione della scheda cartacea (campagne Long): valori finali, senza ricalcoli. Solo GM/Admin. */
export async function saveDaggerheartManualCharacter(
  campaignId: string,
  input: { characterId?: string; baseUpdatedAt?: string; manual: DhManual },
  portrait?: FormData
): Promise<CharResult<{ id: string }>> {
  return writeDhCharacter(
    "saveDaggerheartManualCharacter", campaignId,
    { characterId: input?.characterId, baseUpdatedAt: input?.baseUpdatedAt }, "manual",
    (catalog) => buildDhManualRow(catalog, input?.manual), portrait
  );
}

/** GM/Admin o giocatore assegnato. Restituisce solo le voci di catalogo usate dal PG. */
export async function getDaggerheartSheet(characterId: string): Promise<CharResult<DaggerheartSheet>> {
  try {
    const viewer = await getViewer();
    if (!viewer) return { success: false, error: "Non autenticato." };
    const { data: row } = await viewer.supabase
      .from("campaign_characters")
      .select(CHARACTER_COLUMNS)
      .eq("id", characterId)
      .maybeSingle();
    // Stesso messaggio per PG inesistente o altrui: il link non rivela nulla.
    if (!row || !canReadDhCharacter(viewer, row) || !isDaggerheartSnapshot(row.rules_snapshot)) {
      return { success: false, error: "Personaggio non trovato." };
    }
    const catalog = await readCatalog();
    if (!catalog) return { success: false, error: DH_CATALOG_MISSING_ERROR };
    const sheet = readDhSheet(catalog, row.rules_snapshot);
    if (!sheet) return { success: false, error: DH_INVALID_SHEET_ERROR };
    const { choices, derived } = sheet;
    const entries = usedEntries(catalog, choices, derived);
    if (!entries) return { success: false, error: DH_CATALOG_INCOMPLETE_ERROR };
    return {
      success: true,
      data: {
        id: row.id,
        campaignId: row.campaign_id,
        imageUrl: row.image_url,
        choices,
        derived,
        entries,
        ...(sheet.mode === "manual" ? { manual: sheet.manual } : {}),
      },
    };
  } catch (error) {
    return failure("getDaggerheartSheet", error);
  }
}

/** GM/Admin: tutti i PG e le carte richieste. Giocatore: solo i PG assegnati a lui, senza distinta. */
export async function listDaggerheartCharacters(campaignId: string): Promise<CharResult<DaggerheartCharacterList>> {
  try {
    const viewer = await getViewer();
    if (!viewer) return { success: false, error: "Non autenticato." };
    let query = viewer.supabase.from("campaign_characters").select(CHARACTER_COLUMNS).eq("campaign_id", campaignId);
    if (!viewer.isGmOrAdmin) query = query.eq("assigned_to", viewer.userId);
    const { data, error } = await query.order("created_at", { ascending: false });
    if (error) return failure("listDaggerheartCharacters", error);

    const rows = (data ?? []).filter(
      (row) => canReadDhCharacter(viewer, row) && isDaggerheartSnapshot(row.rules_snapshot)
    );
    if (rows.length === 0) return { success: true, data: { characters: [], cards: [] } };
    const catalog = await readCatalog();
    if (!catalog) return { success: false, error: DH_CATALOG_MISSING_ERROR };

    const characters: DaggerheartCharacterSummary[] = rows.map((row) => {
      return {
        id: row.id,
        name: row.name,
        level: row.level,
        characterClass: row.character_class,
        classSubclass: row.class_subclass,
        imageUrl: row.image_url,
        assignedTo: row.assigned_to,
        updatedAt: row.updated_at,
        sheet: readDhSheet(catalog, row.rules_snapshot),
      };
    });
    const cards = viewer.isGmOrAdmin
      ? cardDemand(
          characters.flatMap((c) => (c.sheet ? [{ characterName: c.name, ...c.sheet }] : [])),
          catalog
        )
      : [];
    return { success: true, data: { characters, cards } };
  } catch (error) {
    return failure("listDaggerheartCharacters", error);
  }
}
