"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { getRequestAuthContext } from "@/utils/supabase/request-auth-context";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { sendEmail, wrapInTemplate, escapeHtml } from "@/lib/email";
import { getNotificationsPaused, hasNotificationsDisabled } from "@/lib/player-emails";
import { uploadToTelegram } from "@/lib/telegram-storage";
import { parseSafeExternalUrl } from "@/lib/security/url";
import type { Database, Json } from "@/types/database.types";
import { backgroundBySlug, raceBySlug } from "@/lib/character-build-catalog";
import {
  mergeSpellcastingIntoSnapshot,
  parseRulesSnapshot,
  parseSpellcastingMetaFromJson,
} from "@/lib/character-rules-snapshot";
import { recomputeCharacterRulesSnapshot } from "@/lib/character-rules-snapshot.server";
import type { CharacterSpellcastingMeta } from "@/lib/sheet-generator/spell-slots";
import { formatSheetSaveError } from "@/lib/sheet-save-errors";
import type { CharacterRulesSnapshotV1 } from "@/lib/character-rules-snapshot";
import {
  DEFAULT_FANTASY_BASE_DATE,
  DEFAULT_FANTASY_CALENDAR_CONFIG,
  deriveCharacterCalendarDate,
  formatFantasyDate,
  normalizeFantasyCalendarConfig,
  normalizeFantasyCalendarDate,
  toCalendarDateJson,
  type FantasyCalendarDate,
} from "@/lib/long-calendar";
import {
  deleteCampaignMemorySource,
  syncCharacterBackgroundToCampaignMemory,
} from "@/lib/campaign-memory-indexer";
import {
  CHARACTER_SHEETS_BUCKET,
  normalizeCharacterSheetStoragePath,
} from "@/lib/character-sheets/storage-path";
import type { GeneratedSheetBuildMeta } from "@/lib/character-sheet-build-meta";
import { normalizeCharacterDraftSheet } from "@/lib/normalize-character-draft-sheet";
import { resolveCharacterXp, type CharacterXpSyncStatus } from "@/lib/character-xp";
import {
  isCharacterSheetV1,
  mergeCharacterSheetIntoSnapshot,
  syncCharacterSheetWithRegistry,
  type CharacterSheetV1,
} from "@/lib/character-sheet";
import {
  executeLevelUpCharacterWithCas,
  mergeRecomputedSnapshot,
  nextMonotonicTimestamp,
  prepareLongCharacterSheetPatch,
  prepareCharacterEditorSnapshot,
  sanitizeGmFeatures,
  spellSlotsForRulesSnapshot,
  validateCharacterLevelAndSubclass,
  type SaveLongCharacterSheetInput,
  type GmDefinedFeatureInput,
} from "@/lib/character-sheet-mutations";

const SIGNED_URL_EXPIRY_SEC = 3600;

type CharResult<T = void> =
  | { success: true; data?: T }
  | { success: false; error: string };

export type CampaignCharacterRow = {
  id: string;
  campaign_id: string;
  name: string;
  image_url: string | null;
  character_class: string | null;
  class_subclass?: string | null;
  armor_class?: number | null;
  hit_points?: number | null;
  /** XP correnti del personaggio. */
  current_xp: number;
  /** Totale compatibile del membro campagna, esposto solo per audit/sync GM. */
  member_xp?: number | null;
  /** Stato di allineamento fra scheda canonica e totale compatibile. */
  xp_sync_status?: CharacterXpSyncStatus;
  /** Livello attuale (1-20). */
  level: number;
  /** Solo per GM/Admin; per i Player non viene mai restituito (null/undefined) */
  sheet_url?: string | null;
  background: string | null;
  assigned_to: string | null;
  /** Ore vissute (Epoch / West Marches). */
  time_offset_hours?: number;
  /** Data fantasy corrente del personaggio. */
  calendar_current_date?: FantasyCalendarDate | null;
  /** Etichetta data fantasy già formattata per UI. */
  calendar_date_label?: string | null;
  /** Monete (campagne lunghe): oro, argento, rame. */
  coins_gp?: number;
  coins_sp?: number;
  coins_cp?: number;
  race_slug?: string | null;
  subclass_slug?: string | null;
  background_slug?: string | null;
  rules_snapshot?: Json | null;
  created_at: string;
  updated_at: string;
};

type CampaignCalendarContext = {
  config: ReturnType<typeof normalizeFantasyCalendarConfig>;
  baseDate: FantasyCalendarDate;
};

function resolveCharacterCalendar(
  calendar: CampaignCalendarContext,
  raw: {
    time_offset_hours?: number | null;
    calendar_anchor_date?: Json | null;
    calendar_anchor_hours?: number | null;
    calendar_current_date?: Json | null;
  }
): { date: FantasyCalendarDate; label: string; json: Json } {
  const safeHours =
    typeof raw.time_offset_hours === "number" && Number.isFinite(raw.time_offset_hours)
      ? Math.max(0, Math.trunc(raw.time_offset_hours))
      : 0;
  const anchorDate = raw.calendar_anchor_date
    ? normalizeFantasyCalendarDate(raw.calendar_anchor_date, calendar.config)
    : null;
  const anchorHours =
    typeof raw.calendar_anchor_hours === "number" && Number.isFinite(raw.calendar_anchor_hours)
      ? raw.calendar_anchor_hours
      : null;
  const derived = deriveCharacterCalendarDate({
    campaignBaseDate: calendar.baseDate,
    characterHours: safeHours,
    config: calendar.config,
    anchorDate,
    anchorHours,
  });
  const fallbackFromDb = raw.calendar_current_date
    ? normalizeFantasyCalendarDate(raw.calendar_current_date, calendar.config)
    : derived;
  const date = derived ?? fallbackFromDb;
  return {
    date,
    label: formatFantasyDate(date, calendar.config),
    json: toCalendarDateJson(date),
  };
}

function formSlug(formData: FormData, key: string): string | null {
  const v = (formData.get(key) as string | null)?.trim();
  if (!v || v === "__none__") return null;
  return v;
}

function parseCharacterSheet(raw: string | null): CharacterSheetV1 | null {
  if (!raw?.trim()) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isCharacterSheetV1(value) ? value : null;
  } catch {
    return null;
  }
}

function normalizeSubraceForRace(raceSlug: string | null, subclassSlug: string | null): string | null {
  if (!raceSlug || !subclassSlug) return null;
  const r = raceBySlug(raceSlug);
  if (!r?.subraces?.some((s) => s.slug === subclassSlug)) return null;
  return subclassSlug;
}

async function getCurrentUserAndRole(): Promise<
  { userId: string; isGmOrAdmin: boolean; supabase: Awaited<ReturnType<typeof createSupabaseServerClient>> } | null
> {
  const { supabase, user, profile } = await getRequestAuthContext();
  if (!user) return null;
  const isGmOrAdmin = profile?.role === "gm" || profile?.role === "admin";
  return { userId: user.id, isGmOrAdmin, supabase };
}

/**
 * GM/Admin: tutti i personaggi della campagna con sheet_url (signed URL).
 * Player: solo il personaggio con assigned_to === user.id; sheet_url non esposto.
 */
export async function getCampaignCharacters(
  campaignId: string
): Promise<CharResult<CampaignCharacterRow[]>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };

  const { userId, isGmOrAdmin, supabase } = ctx;
  const { data: campaignCalendarRow } = await supabase
    .from("campaigns")
    .select("long_calendar_config, long_calendar_base_date")
    .eq("id", campaignId)
    .maybeSingle();
  const calendarConfig = normalizeFantasyCalendarConfig(
    (campaignCalendarRow as { long_calendar_config?: Json | null } | null)?.long_calendar_config ??
      DEFAULT_FANTASY_CALENDAR_CONFIG
  );
  const calendarBaseDate = normalizeFantasyCalendarDate(
    (campaignCalendarRow as { long_calendar_base_date?: Json | null } | null)?.long_calendar_base_date ??
      DEFAULT_FANTASY_BASE_DATE,
    calendarConfig
  );
  const calendarCtx: CampaignCalendarContext = {
    config: calendarConfig,
    baseDate: calendarBaseDate,
  };

  if (isGmOrAdmin) {
    const { data: rows, error } = await supabase
      .from("campaign_characters")
      .select(
        "id, campaign_id, name, image_url, character_class, class_subclass, armor_class, hit_points, current_xp, level, sheet_file_path, background, race_slug, subclass_slug, background_slug, rules_snapshot, assigned_to, time_offset_hours, calendar_anchor_date, calendar_anchor_hours, calendar_current_date, coins_gp, coins_sp, coins_cp, created_at, updated_at"
      )
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[getCampaignCharacters]", error);
      return { success: false, error: error.message ?? "Errore nel caricamento." };
    }

    const list = (rows ?? []) as (Omit<CampaignCharacterRow, "sheet_url"> & {
      sheet_file_path: string | null;
    })[];
    const assignedPlayerIds = Array.from(
      new Set(
        list
          .map((r) => r.assigned_to)
          .filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      )
    );
    const xpByPlayerId = new Map<string, number>();
    if (assignedPlayerIds.length > 0) {
      const { data: memberRows } = await supabase
        .from("campaign_members")
        .select("player_id, xp_earned")
        .eq("campaign_id", campaignId)
        .in("player_id", assignedPlayerIds);
      for (const row of (memberRows ?? []) as Array<{ player_id: string; xp_earned: number | null }>) {
        xpByPlayerId.set(
          row.player_id,
          typeof row.xp_earned === "number" && Number.isFinite(row.xp_earned)
            ? Math.max(0, Math.floor(row.xp_earned))
            : 0
        );
      }
    }
    const withUrls = await Promise.all(list.map(async (row): Promise<CampaignCharacterRow> => {
      let sheet_url: string | null = null;
      if (row.sheet_file_path) {
        const normalizedPath = normalizeCharacterSheetStoragePath(row.sheet_file_path);
        if (normalizedPath) {
          const { data: signed } = await supabase.storage
            .from(CHARACTER_SHEETS_BUCKET)
            .createSignedUrl(normalizedPath, SIGNED_URL_EXPIRY_SEC);
          sheet_url = signed?.signedUrl ?? null;
        }
      }
      const { sheet_file_path: _, ...rest } = row;
      const calendarResolved = resolveCharacterCalendar(calendarCtx, rest);
      const xpResolution = resolveCharacterXp({
        currentXp: rest.current_xp,
        memberXp: rest.assigned_to ? xpByPlayerId.get(rest.assigned_to) : null,
        assignedTo: rest.assigned_to,
      });
      return {
        ...rest,
        current_xp: xpResolution.currentXp,
        member_xp: xpResolution.memberXp,
        xp_sync_status: xpResolution.syncStatus,
        sheet_url,
        time_offset_hours: typeof rest.time_offset_hours === "number" ? rest.time_offset_hours : 0,
        calendar_current_date: calendarResolved.date,
        calendar_date_label: calendarResolved.label,
        coins_gp: typeof (rest as { coins_gp?: number }).coins_gp === "number" ? (rest as { coins_gp: number }).coins_gp : 0,
        coins_sp: typeof (rest as { coins_sp?: number }).coins_sp === "number" ? (rest as { coins_sp: number }).coins_sp : 0,
        coins_cp: typeof (rest as { coins_cp?: number }).coins_cp === "number" ? (rest as { coins_cp: number }).coins_cp : 0,
      };
    }));

    return { success: true, data: withUrls };
  }

  // Player: solo il proprio PG, senza sheet_url / sheet_file_path
  const { data: rows, error } = await supabase
    .from("campaign_characters")
    .select(
      "id, campaign_id, name, image_url, character_class, class_subclass, armor_class, hit_points, current_xp, level, background, race_slug, subclass_slug, background_slug, rules_snapshot, assigned_to, time_offset_hours, calendar_anchor_date, calendar_anchor_hours, calendar_current_date, coins_gp, coins_sp, coins_cp, created_at, updated_at"
    )
    .eq("campaign_id", campaignId)
    .eq("assigned_to", userId)
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) {
    console.error("[getCampaignCharacters]", error);
    return { success: false, error: error.message ?? "Errore nel caricamento." };
  }

  const list: CampaignCharacterRow[] = (rows ?? []).map((r) => {
    const row = r as CampaignCharacterRow & {
      calendar_anchor_date?: Json | null;
      calendar_anchor_hours?: number | null;
      calendar_current_date?: Json | null;
      time_offset_hours?: number;
    };
    const calendarResolved = resolveCharacterCalendar(calendarCtx, row);
    return {
      ...r,
      sheet_url: null,
      time_offset_hours:
        typeof (r as { time_offset_hours?: number }).time_offset_hours === "number"
          ? (r as { time_offset_hours: number }).time_offset_hours
          : 0,
      calendar_current_date: calendarResolved.date,
      calendar_date_label: calendarResolved.label,
      coins_gp: typeof (r as { coins_gp?: number }).coins_gp === "number" ? (r as { coins_gp: number }).coins_gp : 0,
      coins_sp: typeof (r as { coins_sp?: number }).coins_sp === "number" ? (r as { coins_sp: number }).coins_sp : 0,
      coins_cp: typeof (r as { coins_cp?: number }).coins_cp === "number" ? (r as { coins_cp: number }).coins_cp : 0,
    };
  });
  return { success: true, data: list };
}

/** Solo GM. Crea personaggio: upload immagine (pubblica) e PDF (bucket privato). */
export async function createCharacter(
  campaignId: string,
  formData: FormData
): Promise<CharResult<CampaignCharacterRow>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo il Master può creare personaggi." };

  const supabase = ctx.supabase;
  const { data: campaignTypeRow } = await supabase.from("campaigns").select("type").eq("id", campaignId).maybeSingle();
  if (!campaignTypeRow) return { success: false, error: "Campagna non trovata." };
  const campaignType = String((campaignTypeRow as { type?: unknown }).type ?? "");
  const name = (formData.get("name") as string | null)?.trim();
  const characterClass = (formData.get("character_class") as string | null)?.trim() || null;
  const classSubclass = (formData.get("class_subclass") as string | null)?.trim() || null;
  const armorClassRaw = (formData.get("armor_class") as string | null)?.trim() || "";
  const hitPointsRaw = (formData.get("hit_points") as string | null)?.trim() || "";
  const background = (formData.get("background") as string | null)?.trim() ?? null;
  const raceRaw = formSlug(formData, "race_slug");
  const race_slug = raceBySlug(raceRaw) ? raceRaw : null;
  const subclass_slug = normalizeSubraceForRace(race_slug, formSlug(formData, "subclass_slug"));
  const bgRaw = formSlug(formData, "background_slug");
  const background_slug = backgroundBySlug(bgRaw) ? bgRaw : null;
  const levelRaw = (formData.get("level") as string | null)?.trim() || "1";
  const levelValidation = validateCharacterLevelAndSubclass({
    isLong: campaignType === "long",
    isCreate: true,
    prevLevel: 1,
    levelRaw,
    classSubclass,
  });
  if (!levelValidation.ok) {
    return { success: false, error: levelValidation.error };
  }
  const level = levelValidation.level;
  const imageFile = formData.get("image") as File | null;
  const imageUrlFromFormRaw = (formData.get("image_url") as string | null)?.trim() || null;
  const imageUrlFromForm =
    imageUrlFromFormRaw && imageUrlFromFormRaw.startsWith("http")
      ? parseSafeExternalUrl(imageUrlFromFormRaw)
      : imageUrlFromFormRaw;
  const avatarImageBase64 = (formData.get("avatar_image_base64") as string | null)?.trim() || "";
  const avatarImageMimeType =
    (formData.get("avatar_image_mime_type") as string | null)?.trim() || "image/png";
  const sheetFile = formData.get("sheet") as File | null;
  const sheetUrlFromFormRaw = (formData.get("sheet_url") as string | null)?.trim() || null;
  const sheetUrlFromForm = sheetUrlFromFormRaw ? parseSafeExternalUrl(sheetUrlFromFormRaw) : null;
  const generatedSheetPdfBase64 = (formData.get("generated_sheet_pdf_base64") as string | null)?.trim() || "";
  const generatedSheetFileName =
    (formData.get("generated_sheet_file_name") as string | null)?.trim() || "scheda-generata.pdf";
  const generatedArmorClassRaw = (formData.get("generated_sheet_armor_class") as string | null)?.trim() || "";
  const generatedHitPointsRaw = (formData.get("generated_sheet_hit_points") as string | null)?.trim() || "";
  const generatedSpellcastingRaw =
    (formData.get("generated_sheet_spellcasting") as string | null)?.trim() || "";
  const sheetRaw = (formData.get("character_sheet") as string | null)?.trim() || "";
  let characterSheet = sheetRaw ? parseCharacterSheet(sheetRaw) : null;
  if (sheetRaw && !characterSheet) {
    return { success: false, error: "Dati della scheda non validi." };
  }
  if (characterSheet && !(
    (campaignType === "long" && characterSheet.source === "manual") ||
    (["quest", "oneshot"].includes(campaignType) && characterSheet.source === "generator")
  )) {
    return { success: false, error: "Tipo di scheda non consentito per questa campagna." };
  }
  if (generatedSheetPdfBase64 && !["quest", "oneshot"].includes(campaignType)) {
    return { success: false, error: "Il PDF del generatore è disponibile solo per Quest e Oneshot." };
  }
  if (characterSheet && characterSheet.characterName && characterSheet.characterName !== name) {
    return { success: false, error: "Il nome della scheda non corrisponde al personaggio." };
  }
  if (characterSheet && characterSheet.classLabel && characterClass && characterSheet.classLabel !== characterClass) {
    return { success: false, error: "La classe della scheda non corrisponde al personaggio." };
  }
  if (characterSheet && (
    (characterSheet.level !== undefined && characterSheet.level !== level) ||
    ((characterSheet.classSubclass?.trim() || null) !== classSubclass)
  )) return { success: false, error: "Livello o sottoclasse della scheda non corrispondono al personaggio." };

  const featuresRaw = (formData.get("tracked_features") as string | null)?.trim() || "";
  let trackedFeatures: Array<Record<string, unknown>> | undefined;
  if (featuresRaw) {
    if (campaignType !== "long" || !characterSheet) return { success: false, error: "Capacità non consentite per questa campagna." };
    try {
      trackedFeatures = sanitizeGmFeatures(JSON.parse(featuresRaw) as GmDefinedFeatureInput[], []) ?? undefined;
    } catch { /* Invalid JSON is rejected below. */ }
    if (!trackedFeatures) return { success: false, error: "Capacità a usi non valide." };
  }

  if (!name) return { success: false, error: "Il nome del personaggio è obbligatorio." };
  if (characterSheet) {
    const synced = syncCharacterSheetWithRegistry(characterSheet, {
      name, character_class: characterClass, class_subclass: classSubclass,
      armor_class: characterSheet.armorClass ?? null, level,
    });
    const normalized = normalizeCharacterDraftSheet(synced);
    if (!normalized.ok) return { success: false, error: normalized.error };
    characterSheet = normalized.sheet;
  }
  const armorClass = armorClassRaw !== "" ? Number.parseInt(armorClassRaw, 10) : null;
  const hitPoints = hitPointsRaw !== "" ? Number.parseInt(hitPointsRaw, 10) : null;
  if (armorClassRaw !== "" && (Number.isNaN(armorClass as number) || (armorClass as number) < 0)) {
    return { success: false, error: "CA non valida." };
  }
  if (hitPointsRaw !== "" && (Number.isNaN(hitPoints as number) || (hitPoints as number) < 0)) {
    return { success: false, error: "PF non validi." };
  }

  let image_url: string | null = null;
  if (imageFile && imageFile instanceof File && imageFile.size > 0) {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowed.includes(imageFile.type)) {
      return { success: false, error: "Formato immagine non supportato. Usa JPG, PNG, WebP o GIF." };
    }
    try {
      const fileId = await uploadToTelegram(imageFile);
      image_url = `/api/tg-image/${encodeURIComponent(fileId)}`;
    } catch (uploadErr) {
      console.error("[createCharacter] Telegram upload", uploadErr);
      return { success: false, error: uploadErr instanceof Error ? uploadErr.message : "Errore caricamento immagine." };
    }
  } else if (avatarImageBase64) {
    try {
      const bytes = Buffer.from(avatarImageBase64, "base64");
      if (!bytes.length) {
        return { success: false, error: "Immagine caricata non valida." };
      }
      const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      const mime = allowed.includes(avatarImageMimeType) ? avatarImageMimeType : "image/png";
      const ext = mime === "image/jpeg" ? "jpg" : mime.split("/")[1] ?? "png";
      const blob = new Blob([bytes], { type: mime });
      const file = new File([blob], `avatar.${ext}`, { type: mime });
      const fileId = await uploadToTelegram(file);
      image_url = `/api/tg-image/${encodeURIComponent(fileId)}`;
    } catch (uploadErr) {
      console.error("[createCharacter] avatar base64 upload", uploadErr);
      return {
        success: false,
        error: uploadErr instanceof Error ? uploadErr.message : "Errore caricamento ritratto.",
      };
    }
  } else if (imageUrlFromForm) {
    image_url = imageUrlFromForm;
  }
  if (imageUrlFromFormRaw && imageUrlFromFormRaw.startsWith("http") && !imageUrlFromForm) {
    return { success: false, error: "URL immagine non valido o non consentito." };
  }

  let sheet_file_path: string | null = null;
  if (sheetUrlFromFormRaw && !sheetUrlFromForm) {
    return { success: false, error: "URL scheda non valido o non consentito." };
  }
  if (sheetUrlFromForm) {
    sheet_file_path = normalizeCharacterSheetStoragePath(sheetUrlFromForm) ?? sheetUrlFromForm;
  } else if (sheetFile && sheetFile instanceof File && sheetFile.size > 0) {
    if (sheetFile.type !== "application/pdf") {
      return { success: false, error: "La scheda tecnica deve essere un file PDF." };
    }
    const safeName = sheetFile.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
    const path = `${campaignId}/${randomUUID()}-${safeName}`;
    const { error: uploadErr } = await supabase.storage
      .from(CHARACTER_SHEETS_BUCKET)
      .upload(path, sheetFile, { contentType: "application/pdf", upsert: false });
    if (uploadErr) {
      console.error("[createCharacter] sheet upload", uploadErr);
      return { success: false, error: uploadErr.message ?? "Errore caricamento PDF." };
    }
    sheet_file_path = path;
  } else if (generatedSheetPdfBase64) {
    let bytes: Buffer;
    try {
      bytes = Buffer.from(generatedSheetPdfBase64, "base64");
    } catch {
      return { success: false, error: "PDF generato non valido." };
    }
    if (!bytes.length) {
      return { success: false, error: "PDF generato vuoto." };
    }
    const safeName = generatedSheetFileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
    const path = `${campaignId}/${randomUUID()}-${safeName}`;
    const { error: uploadErr } = await supabase.storage
      .from(CHARACTER_SHEETS_BUCKET)
      .upload(path, bytes, { contentType: "application/pdf", upsert: false });
    if (uploadErr) {
      console.error("[createCharacter] generated sheet upload", uploadErr);
      return { success: false, error: uploadErr.message ?? "Errore caricamento PDF generato." };
    }
    sheet_file_path = path;
  }

  let finalArmorClass = armorClass;
  let finalHitPoints = hitPoints;
  if (finalArmorClass == null && generatedArmorClassRaw) {
    const parsed = Number.parseInt(generatedArmorClassRaw, 10);
    if (Number.isFinite(parsed) && parsed >= 0) finalArmorClass = parsed;
  }
  if (finalHitPoints == null && generatedHitPointsRaw) {
    const parsed = Number.parseInt(generatedHitPointsRaw, 10);
    if (Number.isFinite(parsed) && parsed >= 0) finalHitPoints = parsed;
  }
  if (characterSheet?.armorClass !== undefined) finalArmorClass = characterSheet.armorClass;
  if (characterSheet?.hpMax !== undefined) finalHitPoints = characterSheet.hpMax;
  if (characterSheet) {
    characterSheet = syncCharacterSheetWithRegistry(characterSheet, {
      name, character_class: characterClass, class_subclass: classSubclass,
      armor_class: finalArmorClass, level,
    });
  }

  let rules_snapshot = await recomputeCharacterRulesSnapshot({
    campaignId,
    level,
    characterClass: characterClass,
    classSubclass,
    raceSlug: race_slug,
    subclassSlug: subclass_slug,
    backgroundSlug: background_slug,
  });
  if (characterSheet) {
    Object.assign(rules_snapshot, {
      character_sheet: characterSheet,
      ...(characterSheet.hpMax === undefined ? {} : { max_hp: characterSheet.hpMax }),
      ...(spellSlotsForRulesSnapshot(characterSheet) === undefined ? {} : { spellSlots: spellSlotsForRulesSnapshot(characterSheet) }),
      ...(trackedFeatures?.length ? { features: trackedFeatures } : {}),
    });
  }
  const generatedSpellcasting = parseSpellcastingMetaFromJson(generatedSpellcastingRaw);
  if (generatedSpellcasting) {
    rules_snapshot = mergeSpellcastingIntoSnapshot(rules_snapshot, generatedSpellcasting);
  }

  const { data: row, error } = await supabase
    .from("campaign_characters")
    .insert({
      campaign_id: campaignId,
      name,
      image_url,
      character_class: characterClass,
      class_subclass: classSubclass,
      armor_class: finalArmorClass,
      hit_points: finalHitPoints,
      level,
      sheet_file_path,
      background,
      race_slug,
      subclass_slug,
      background_slug,
      rules_snapshot: rules_snapshot as unknown as Json,
      assigned_to: null,
    })
    .select(
      "id, campaign_id, name, image_url, character_class, class_subclass, armor_class, hit_points, current_xp, level, background, race_slug, subclass_slug, background_slug, rules_snapshot, assigned_to, created_at, updated_at"
    )
    .single();

  if (error) {
    console.error("[createCharacter]", error);
    if (sheet_file_path) await supabase.storage.from(CHARACTER_SHEETS_BUCKET).remove([sheet_file_path]);
    return { success: false, error: error.message ?? "Errore nella creazione." };
  }

  try {
    const admin = createSupabaseAdminClient();
    await syncCharacterBackgroundToCampaignMemory(admin, row.id, { campaignId });
  } catch (memoryErr) {
    console.error("[createCharacter] campaign memory sync", memoryErr);
  }

  revalidatePath(`/campaigns/${campaignId}`);
  return { success: true, data: { ...row, sheet_url: null } as CampaignCharacterRow };
}

/** Solo GM. Aggiorna nome, avatar, scheda PDF e background di un personaggio. */
export async function updateCharacter(
  characterId: string,
  campaignId: string,
  formData: FormData
): Promise<CharResult<CampaignCharacterRow>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo il Master può modificare personaggi." };

  const supabase = ctx.supabase;
  const name = (formData.get("name") as string | null)?.trim();
  if (!name) return { success: false, error: "Il nome del personaggio è obbligatorio." };

  const hasClassField = formData.has("character_class");
  const hasSubclassField = formData.has("class_subclass");
  const hasArmorClassField = formData.has("armor_class");
  const hasHitPointsField = formData.has("hit_points");
  const hasCoinsFields =
    formData.has("coins_gp") || formData.has("coins_sp") || formData.has("coins_cp");
  const characterClassFromForm = (formData.get("character_class") as string | null)?.trim() || null;
  const classSubclassFromForm = (formData.get("class_subclass") as string | null)?.trim() || null;
  const levelRaw = (formData.get("level") as string | null)?.trim() || "";
  const armorClassRaw = (formData.get("armor_class") as string | null)?.trim() || "";
  const hitPointsRaw = (formData.get("hit_points") as string | null)?.trim() || "";
  const parsedArmorClass = armorClassRaw !== "" ? Number.parseInt(armorClassRaw, 10) : null;
  const parsedHitPoints = hitPointsRaw !== "" ? Number.parseInt(hitPointsRaw, 10) : null;
  if (armorClassRaw !== "" && (!/^\d+$/.test(armorClassRaw) || !Number.isSafeInteger(parsedArmorClass) || (parsedArmorClass as number) > 1000)) {
    return { success: false, error: "CA non valida." };
  }
  if (hitPointsRaw !== "" && (!/^\d+$/.test(hitPointsRaw) || !Number.isSafeInteger(parsedHitPoints) || (parsedHitPoints as number) > 100000)) {
    return { success: false, error: "PF non validi." };
  }

  const background = formData.has("background")
    ? ((formData.get("background") as string | null)?.trim() ?? null)
    : undefined;
  const hasRaceField = formData.has("race_slug");
  const hasSubraceField = formData.has("subclass_slug");
  const hasBgSlugField = formData.has("background_slug");
  const raceRaw = formSlug(formData, "race_slug");
  const bgRaw = formSlug(formData, "background_slug");
  const { data: campaignRow } = await supabase
    .from("campaigns")
    .select("type")
    .eq("id", campaignId)
    .single();
  const isLong = campaignRow?.type === "long";

  const coinsGpRaw = (formData.get("coins_gp") as string | null)?.trim() ?? "0";
  const coinsSpRaw = (formData.get("coins_sp") as string | null)?.trim() ?? "0";
  const coinsCpRaw = (formData.get("coins_cp") as string | null)?.trim() ?? "0";
  const coinsGp = Number.parseInt(coinsGpRaw, 10);
  const coinsSp = Number.parseInt(coinsSpRaw, 10);
  const coinsCp = Number.parseInt(coinsCpRaw, 10);
  if (
    isLong &&
    hasCoinsFields &&
    (Number.isNaN(coinsGp) || coinsGp < 0 || Number.isNaN(coinsSp) || coinsSp < 0 || Number.isNaN(coinsCp) || coinsCp < 0)
  ) {
    return { success: false, error: "Monete non valide (numeri interi ≥ 0)." };
  }
  const removeImage = formData.get("remove_image") === "on";
  const removeSheet = formData.get("remove_sheet") === "on";
  const imageFile = formData.get("image") as File | null;
  const imageUrlFromFormRaw = (formData.get("image_url") as string | null)?.trim() || null;
  const imageUrlFromForm =
    imageUrlFromFormRaw && imageUrlFromFormRaw.startsWith("http")
      ? parseSafeExternalUrl(imageUrlFromFormRaw)
      : imageUrlFromFormRaw;
  const sheetFile = formData.get("sheet") as File | null;
  const sheetUrlFromFormRaw = (formData.get("sheet_url") as string | null)?.trim() || null;
  const sheetUrlFromForm = sheetUrlFromFormRaw ? parseSafeExternalUrl(sheetUrlFromFormRaw) : null;

  const { data: existing, error: fetchErr } = await supabase
    .from("campaign_characters")
    .select("image_url, sheet_file_path, level, character_class, class_subclass, armor_class, hit_points, background, race_slug, subclass_slug, background_slug, rules_snapshot, updated_at")
    .eq("id", characterId)
    .eq("campaign_id", campaignId)
    .single();

  if (fetchErr || !existing) return { success: false, error: "Personaggio non trovato." };
  const existingTyped = existing as {
    image_url: string | null;
    sheet_file_path: string | null;
    level?: number | null;
    character_class?: string | null;
    class_subclass?: string | null;
    armor_class?: number | null;
    hit_points?: number | null;
    background?: string | null;
    race_slug?: string | null;
    subclass_slug?: string | null;
    background_slug?: string | null;
    rules_snapshot?: unknown;
    updated_at: string;
  };
  const editorRevision = formData.has("expected_updated_at") ? String(formData.get("expected_updated_at") ?? "") : null;
  if (editorRevision !== null && (!Number.isFinite(Date.parse(editorRevision)) || editorRevision !== existingTyped.updated_at)) {
    return { success: false, error: "Il personaggio è stato aggiornato da un altro dispositivo. Ricarica la scheda prima di salvare." };
  }
  if (editorRevision !== null && !["long", "quest", "oneshot"].includes(String(campaignRow?.type ?? ""))) {
    return { success: false, error: "Editor non consentito per questa campagna." };
  }
  if (formData.has("character_sheet") && editorRevision === null) {
    return { success: false, error: "Revisione della scheda mancante. Ricarica la pagina." };
  }
  let editorSheet: CharacterSheetV1 | null = null;
  let editorFeatures: GmDefinedFeatureInput[] | undefined;
  let currentHp: number | null | undefined;
  if (editorRevision !== null) {
    editorSheet = parseCharacterSheet(String(formData.get("character_sheet") ?? ""));
    if (!editorSheet) return { success: false, error: "Dati della scheda non validi." };
    if (formData.has("tracked_features")) {
      try { editorFeatures = JSON.parse(String(formData.get("tracked_features"))); }
      catch { return { success: false, error: "Capacità a usi non valide." }; }
      if (!editorFeatures || !sanitizeGmFeatures(editorFeatures, [])) return { success: false, error: "Capacità a usi non valide." };
    }
    if (formData.has("hit_points_current")) {
      const raw = String(formData.get("hit_points_current") ?? "").trim();
      const max = editorSheet.hpMax ?? 100000;
      if (raw && (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > max)) {
        return { success: false, error: "PF attuali non validi." };
      }
      currentHp = raw ? Number(raw) : null;
    }
  }
  if (editorSheet?.hpMax !== undefined && (currentHp !== undefined || editorSheet.hpMax !== (existingTyped.rules_snapshot as { max_hp?: number; character_sheet?: { hpMax?: number } } | null)?.character_sheet?.hpMax)) {
    const nextCurrent = currentHp === undefined ? (existing as { hit_points?: number | null }).hit_points : currentHp;
    if (typeof nextCurrent === "number" && nextCurrent > editorSheet.hpMax) {
      return { success: false, error: "I PF attuali superano i PF massimi. Correggi i PF attuali prima di salvare." };
    }
  }
  const characterClass = hasClassField ? characterClassFromForm : (existingTyped.character_class ?? null);
  const classSubclass = hasSubclassField ? classSubclassFromForm : (existingTyped.class_subclass ?? null);
  const armorClass = hasArmorClassField ? parsedArmorClass : (existingTyped.armor_class ?? null);
  const race_slug = hasRaceField ? (raceBySlug(raceRaw) || raceRaw === existingTyped.race_slug ? raceRaw : null) : (existingTyped.race_slug ?? null);
  const subclass_slug = hasRaceField || hasSubraceField
    ? (hasSubraceField && formSlug(formData, "subclass_slug") === existingTyped.subclass_slug && race_slug === existingTyped.race_slug
      ? existingTyped.subclass_slug ?? null
      : normalizeSubraceForRace(race_slug, hasSubraceField ? formSlug(formData, "subclass_slug") : (existingTyped.subclass_slug ?? null)))
    : (existingTyped.subclass_slug ?? null);
  const background_slug = hasBgSlugField
    ? (backgroundBySlug(bgRaw) || bgRaw === existingTyped.background_slug ? bgRaw : null)
    : (existingTyped.background_slug ?? null);

  const prevLevel = typeof existingTyped.level === "number" ? existingTyped.level : 1;
  const levelValidation = validateCharacterLevelAndSubclass({
    isLong,
    isCreate: false,
    prevLevel,
    levelRaw,
    classSubclass,
  });
  if (!levelValidation.ok) {
    return { success: false, error: levelValidation.error };
  }
  const nextLevel = levelValidation.level;

  const recomputedRulesSnapshot = await recomputeCharacterRulesSnapshot({
    campaignId,
    level: nextLevel,
    characterClass,
    classSubclass,
    raceSlug: race_slug,
    subclassSlug: subclass_slug,
    backgroundSlug: background_slug,
  });
  let rules_snapshot = mergeRecomputedSnapshot(
    recomputedRulesSnapshot,
    existingTyped.rules_snapshot,
  );
  if (isCharacterSheetV1(rules_snapshot.character_sheet)) {
    rules_snapshot.character_sheet = syncCharacterSheetWithRegistry(rules_snapshot.character_sheet, {
      name,
      character_class: characterClass,
      class_subclass: classSubclass,
      armor_class: armorClass,
      level: nextLevel,
    });
  }


  if (editorRevision !== null && editorSheet) {
    const prepared = prepareCharacterEditorSnapshot({
      previous: existingTyped.rules_snapshot, computed: recomputedRulesSnapshot, sheet: editorSheet,
      registry: { name, characterClass, classSubclass, armorClass, level: nextLevel },
      replaceRecovered: formData.get("replace_recovered") === "on", trackedFeatures: editorFeatures,
    });
    if (!prepared.ok) return { success: false, error: prepared.error };
    rules_snapshot = prepared.snapshot as typeof rules_snapshot;
  }

  if ((imageFile instanceof File ? imageFile.size : 0) + (sheetFile instanceof File ? sheetFile.size : 0) > 4 * 1024 * 1024) {
    return { success: false, error: "Avatar e PDF non devono superare 4 MB totali." };
  }
  if (sheetFile instanceof File && sheetFile.size > 0 && sheetFile.type !== "application/pdf") {
    return { success: false, error: "La scheda tecnica deve essere un file PDF." };
  }
  if (sheetUrlFromFormRaw && !sheetUrlFromForm) return { success: false, error: "URL scheda non valido o non consentito." };
  if (imageUrlFromFormRaw && imageUrlFromFormRaw.startsWith("http") && !imageUrlFromForm) {
    return { success: false, error: "URL immagine non valido o non consentito." };
  }
  let image_url: string | null = existing.image_url;
  if (removeImage) {
    image_url = null;
  } else if (imageFile && imageFile instanceof File && imageFile.size > 0) {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowed.includes(imageFile.type)) {
      return { success: false, error: "Formato immagine non supportato. Usa JPG, PNG, WebP o GIF." };
    }
    try {
      const fileId = await uploadToTelegram(imageFile);
      image_url = `/api/tg-image/${encodeURIComponent(fileId)}`;
    } catch (uploadErr) {
      console.error("[updateCharacter] Telegram upload", uploadErr);
      return { success: false, error: uploadErr instanceof Error ? uploadErr.message : "Errore caricamento immagine." };
    }
  } else if (imageUrlFromForm) {
    image_url = imageUrlFromForm;
  }
  if (imageUrlFromFormRaw && imageUrlFromFormRaw.startsWith("http") && !imageUrlFromForm) {
    return { success: false, error: "URL immagine non valido o non consentito." };
  }

  let newlyUploadedPath: string | null = null;
  let sheet_file_path: string | null = (existing as { sheet_file_path: string | null }).sheet_file_path;
  if (removeSheet) {
    sheet_file_path = null;
  } else if (sheetUrlFromFormRaw && !sheetUrlFromForm) {
    return { success: false, error: "URL scheda non valido o non consentito." };
  } else if (sheetUrlFromForm) {
    sheet_file_path = normalizeCharacterSheetStoragePath(sheetUrlFromForm) ?? sheetUrlFromForm;
  } else if (sheetFile && sheetFile instanceof File && sheetFile.size > 0) {
    if (sheetFile.type !== "application/pdf") {
      return { success: false, error: "La scheda tecnica deve essere un file PDF." };
    }
    const safeName = sheetFile.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
    const path = `${campaignId}/${randomUUID()}-${safeName}`;
    const { error: uploadErr } = await supabase.storage
      .from(CHARACTER_SHEETS_BUCKET)
      .upload(path, sheetFile, { contentType: "application/pdf", upsert: false });
    if (uploadErr) {
      console.error("[updateCharacter] sheet upload", uploadErr);
      return { success: false, error: uploadErr.message ?? "Errore caricamento PDF." };
    }
    sheet_file_path = path;
    newlyUploadedPath = path;
  }

  const { data: row, error } = await supabase
    .from("campaign_characters")
    .update({
      name,
      image_url,
      character_class: characterClass,
      class_subclass: classSubclass,
      armor_class: armorClass,
      ...(editorRevision !== null ? (currentHp !== undefined ? { hit_points: currentHp } : {}) : hasHitPointsField ? { hit_points: parsedHitPoints } : {}),
      sheet_file_path,
      level: nextLevel,
      background: background === undefined ? (existingTyped.background ?? null) : background,
      race_slug,
      subclass_slug,
      background_slug,
      rules_snapshot: rules_snapshot as unknown as Json,
      ...(isLong && hasCoinsFields ? { coins_gp: coinsGp, coins_sp: coinsSp, coins_cp: coinsCp } : {}),
      updated_at: nextMonotonicTimestamp(existing.updated_at),
    })
    .eq("id", characterId)
    .eq("campaign_id", campaignId)
    .eq("updated_at", editorRevision ?? existing.updated_at)
    .select(
      "id, campaign_id, name, image_url, character_class, class_subclass, armor_class, hit_points, current_xp, level, background, race_slug, subclass_slug, background_slug, rules_snapshot, assigned_to, coins_gp, coins_sp, coins_cp, created_at, updated_at"
    )
    .maybeSingle();

  if (error) {
    console.error("[updateCharacter]", error);
    if (newlyUploadedPath) {
      await supabase.storage.from(CHARACTER_SHEETS_BUCKET).remove([newlyUploadedPath]);
    }
    return { success: false, error: error.message ?? "Errore nell'aggiornamento." };
  }
  if (!row) {
    if (newlyUploadedPath) {
      await supabase.storage.from(CHARACTER_SHEETS_BUCKET).remove([newlyUploadedPath]);
    }
    return { success: false, error: "Il personaggio è stato aggiornato da un altro dispositivo. Ricarica la scheda e riprova." };
  }

  try {
    const admin = createSupabaseAdminClient();
    await syncCharacterBackgroundToCampaignMemory(admin, characterId, { campaignId });
  } catch (memoryErr) {
    console.error("[updateCharacter] campaign memory sync", memoryErr);
  }

  revalidatePath(`/campaigns/${campaignId}`);
  return { success: true, data: { ...row, sheet_url: null } as CampaignCharacterRow };
}

export type SaveLongCampaignCharacterSheetPayload = SaveLongCharacterSheetInput;

/** Manual GM/Admin sheet editor for Long campaigns; CAS prevents overwriting newer mobile resources. */
export async function saveLongCampaignCharacterSheet(
  characterId: string,
  campaignId: string,
  payload: SaveLongCampaignCharacterSheetPayload,
): Promise<CharResult<CampaignCharacterRow>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo Master/Admin possono compilare la scheda." };
  if (!payload || typeof payload !== "object" || !payload.identity || !isCharacterSheetV1(payload.character_sheet)) {
    return { success: false, error: "Dati della scheda manuale non validi." };
  }
  const supabase = ctx.supabase;
  const { data: campaign } = await supabase.from("campaigns").select("type").eq("id", campaignId).maybeSingle();
  if (!campaign || (campaign as { type?: string }).type !== "long") {
    return { success: false, error: "La compilazione manuale è disponibile solo per le Campagne Long." };
  }
  const { data: existing, error: fetchError } = await supabase
    .from("campaign_characters")
    .select("id, campaign_id, name, character_class, class_subclass, level, armor_class, hit_points, background, rules_snapshot, assigned_to, updated_at")
    .eq("id", characterId)
    .eq("campaign_id", campaignId)
    .maybeSingle();
  if (fetchError || !existing) return { success: false, error: "Personaggio non trovato." };

  const prepared = prepareLongCharacterSheetPatch(existing, payload);
  if (!prepared.ok) {
    return { success: false, error: prepared.error };
  }
  const patch = {
    ...prepared.patch,
    rules_snapshot: prepared.patch.rules_snapshot as unknown as Json,
  };
  const { data: row, error } = await supabase
    .from("campaign_characters")
    .update(patch)
    .eq("id", characterId)
    .eq("campaign_id", campaignId)
    .eq("updated_at", payload.expectedUpdatedAt)
    .select("id, campaign_id, name, image_url, character_class, class_subclass, armor_class, hit_points, current_xp, level, background, race_slug, subclass_slug, background_slug, rules_snapshot, assigned_to, coins_gp, coins_sp, coins_cp, created_at, updated_at")
    .maybeSingle();
  if (error) {
    console.error("[saveLongCampaignCharacterSheet]", error);
    return { success: false, error: error.message ?? "Errore nel salvataggio." };
  }
  if (!row) return { success: false, error: "Conflitto di revisione: la scheda è cambiata. Ricaricala e riprova." };
  revalidatePath(`/campaigns/${campaignId}`);
  return { success: true, data: { ...row, sheet_url: null } as CampaignCharacterRow };
}

/** Solo GM. Assegna un personaggio a un giocatore. */
export async function assignCharacter(
  characterId: string,
  playerId: string | null
): Promise<CharResult<void>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo il Master può assegnare personaggi." };

  const supabase = ctx.supabase;

  const { data: char, error: fetchErr } = await supabase
    .from("campaign_characters")
    .select("campaign_id, name, assigned_to")
    .eq("id", characterId)
    .single();

  if (fetchErr || !char) return { success: false, error: "Personaggio non trovato." };

  const admin = createSupabaseAdminClient({ actorId: ctx.userId });
  const assignment: Database["public"]["Functions"]["assign_character_with_xp"]["Args"] = {
    p_character_id: characterId,
    p_campaign_id: char.campaign_id,
    p_player_id: playerId || null,
    p_actor_id: ctx.userId,
    p_previous_player_id: char.assigned_to ?? null,
  };
  const { error } = await admin.rpc("assign_character_with_xp" as never, assignment as never);
  if (error) {
    return {
      success: false,
      error: error.message === "oneshot_booking_required"
        ? "Per assegnare il PG serve una prenotazione confermata a un tavolo aperto."
        : error.message === "character_assignment_conflict"
        ? "Assegnazione modificata da un altro utente. Ricarica la scheda."
        : error.message || "Errore nell'assegnazione.",
    };
  }

  if (playerId) {
    try {
      const paused = await getNotificationsPaused();
      const optedOut = await hasNotificationsDisabled(playerId);
      if (!paused && !optedOut) {
        const { data: authUser } = await admin.auth.admin.getUserById(playerId);
        const toEmail = authUser?.user?.email;
        if (toEmail) {
          void sendEmail({
            to: toEmail,
            subject: `Ti è stato assegnato un Personaggio: ${char.name}`,
            html: wrapInTemplate(
              `<p>Il Master ti ha assegnato il personaggio <strong>${escapeHtml(char.name)}</strong>.</p><p>Scopri il tuo background e la tua scheda sul sito.</p>`
            ),
          });
        }
      }
    } catch (mailErr) {
      console.error("[assignCharacter] invio email:", mailErr);
    }
  }

  revalidatePath(`/campaigns/${char.campaign_id}`);
  return { success: true };
}

/** Solo GM. Elimina personaggio e file associati. */
export async function deleteCharacter(characterId: string): Promise<CharResult<{ campaignId: string }>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo il Master può eliminare personaggi." };

  const supabase = ctx.supabase;

  const { data: row, error: fetchErr } = await supabase
    .from("campaign_characters")
    .select("campaign_id")
    .eq("id", characterId)
    .single();

  if (fetchErr || !row) return { success: false, error: "Personaggio non trovato." };

  const { data: deleted, error: delErr } = await supabase
    .from("campaign_characters")
    .delete()
    .eq("id", characterId)
    .select("id");
  if (delErr) {
    console.error("[deleteCharacter]", delErr);
    return { success: false, error: delErr.message ?? "Errore nell'eliminazione." };
  }
  if (!deleted?.length) {
    console.error("[deleteCharacter] nessuna riga eliminata", characterId);
    return { success: false, error: "Il personaggio non è stato eliminato. Ricarica la pagina e riprova." };
  }

  try {
    const admin = createSupabaseAdminClient();
    await deleteCampaignMemorySource(admin, row.campaign_id, "character_background", characterId);
  } catch (memoryErr) {
    console.error("[deleteCharacter] campaign memory delete", memoryErr);
  }

  revalidatePath(`/campaigns/${row.campaign_id}`);
  return { success: true, data: { campaignId: row.campaign_id } };
}

export type EligiblePlayer = { id: string; label: string };

/** Incrementa di 1 il livello del personaggio (max 20). Solo GM/Admin; aggiorna anche `rules_snapshot` con CAS su `updated_at`. */
export async function levelUpCharacter(
  characterId: string
): Promise<CharResult<{ campaignId: string; newLevel: number }>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  const { isGmOrAdmin, supabase } = ctx;
  if (!isGmOrAdmin) {
    return { success: false, error: "Solo il Master o un admin può confermare il passaggio di livello." };
  }

  let result: Awaited<ReturnType<typeof executeLevelUpCharacterWithCas>>;
  try {
    result = await executeLevelUpCharacterWithCas(characterId, {
      getCharacter: async (id) => {
        const { data, error } = await supabase
          .from("campaign_characters")
          .select("id, campaign_id, level, character_class, class_subclass, race_slug, subclass_slug, background_slug, rules_snapshot, updated_at")
          .eq("id", id)
          .maybeSingle();
        if (error) throw error;
        return data;
      },
      getCampaignType: async (campaignId) => {
        const { data, error } = await supabase
          .from("campaigns")
          .select("type")
          .eq("id", campaignId)
          .maybeSingle();
        if (error) throw error;
        return (data as { type?: string } | null)?.type ?? null;
      },
      recomputeSnapshot: recomputeCharacterRulesSnapshot,
      compareAndSwap: async (id, expectedUpdatedAt, patch) => {
        const { data, error } = await supabase
          .from("campaign_characters")
          .update({
            level: patch.level,
            rules_snapshot: patch.rules_snapshot as unknown as Json,
            updated_at: patch.updated_at,
          })
          .eq("id", id)
          .eq("updated_at", expectedUpdatedAt)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        return data;
      },
    });
  } catch (updateError) {
    console.error("[levelUpCharacter]", updateError);
    return {
      success: false,
      error: updateError instanceof Error ? updateError.message : "Errore durante il passaggio di livello.",
    };
  }

  if (!result.success) {
    return { success: false, error: result.error };
  }

  try {
    const admin = createSupabaseAdminClient();
    await syncCharacterBackgroundToCampaignMemory(admin, characterId, {
      campaignId: result.data.campaignId,
    });
  } catch (memoryErr) {
    console.error("[levelUpCharacter] campaign memory sync", memoryErr);
  }

  revalidatePath(`/campaigns/${result.data.campaignId}`);
  return { success: true, data: result.data };
}

/**
 * Solo GM/Admin. Restituisce i giocatori iscritti e approvati (o che hanno partecipato)
 * alle sessioni della campagna, più i membri campagna, per la Select di assegnazione PG.
 */
export async function getCampaignEligiblePlayers(
  campaignId: string
): Promise<CharResult<EligiblePlayer[]>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Non autorizzato." };

  const supabase = ctx.supabase;

  const { data: campaign } = await supabase.from("campaigns").select("type").eq("id", campaignId).single();
  const isOneshot = campaign?.type === "oneshot";
  const sessionsQuery = supabase.from("sessions").select("id").eq("campaign_id", campaignId);
  if (isOneshot) sessionsQuery.eq("status", "scheduled");
  const { data: sessions } = await sessionsQuery;

  const sessionIds = (sessions ?? []).map((s) => s.id);
  const playerIds = new Set<string>();

  if (sessionIds.length > 0) {
    const { data: signups } = await supabase
      .from("session_signups")
      .select("player_id")
      .in("session_id", sessionIds)
      .in("status", ["approved", "confirmed", "attended"]);
    (signups ?? []).forEach((s) => playerIds.add(s.player_id));
  }

  const { data: members } = await supabase
    .from("campaign_members")
    .select("player_id")
    .eq("campaign_id", campaignId);
  if (!isOneshot) (members ?? []).forEach((m) => playerIds.add(m.player_id));

  const ids = Array.from(playerIds);
  if (ids.length === 0) {
    return { success: true, data: [] };
  }

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, display_name")
    .in("id", ids);

  const list: EligiblePlayer[] = (profiles ?? []).map((p: { id: string; first_name: string | null; last_name: string | null; display_name: string | null }) => {
    const full = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
    const label = full || p.display_name?.trim() || `Utente ${p.id.slice(0, 8)}`;
    return { id: p.id, label };
  });

  list.sort((a, b) => a.label.localeCompare(b.label));
  return { success: true, data: list };
}

export type ForceCharacterTimeSyncResult =
  | { success: true; message: string }
  | { success: false; error: string };

export type CharacterCalendarOverrideResult =
  | { success: true; message: string }
  | { success: false; error: string };

export type SetCharacterExperienceResult =
  | { success: true; message: string }
  | { success: false; error: string };

/**
 * GM/Admin: sovrascrive le ore Epoch del personaggio (sincronizzazione forzata).
 */
export async function forceCharacterTimeSync(
  characterId: string,
  newTime: number
): Promise<ForceCharacterTimeSyncResult> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo GM o Admin." };
  const id = characterId?.trim();
  if (!id) return { success: false, error: "Personaggio non valido." };

  const hours = Number.isFinite(newTime) ? Math.max(0, Math.floor(newTime)) : 0;

  const admin = createSupabaseAdminClient();

  const { data: rowRaw, error: fetchErr } = await admin
    .from("campaign_characters")
    .select("id, campaign_id, calendar_anchor_date, calendar_anchor_hours")
    .eq("id", id)
    .maybeSingle();

  const row = rowRaw as {
    id: string;
    campaign_id: string;
    calendar_anchor_date: Json | null;
    calendar_anchor_hours: number | null;
  } | null;
  if (fetchErr || !row) {
    return { success: false, error: fetchErr?.message ?? "Personaggio non trovato." };
  }

  const { data: calendarRow } = await admin
    .from("campaigns")
    .select("long_calendar_config, long_calendar_base_date")
    .eq("id", row.campaign_id)
    .maybeSingle();
  const config = normalizeFantasyCalendarConfig(
    (calendarRow as { long_calendar_config?: Json | null } | null)?.long_calendar_config ?? DEFAULT_FANTASY_CALENDAR_CONFIG
  );
  const baseDate = normalizeFantasyCalendarDate(
    (calendarRow as { long_calendar_base_date?: Json | null } | null)?.long_calendar_base_date ?? DEFAULT_FANTASY_BASE_DATE,
    config
  );
  const anchorDate = row.calendar_anchor_date ? normalizeFantasyCalendarDate(row.calendar_anchor_date, config) : null;
  const nextDate = deriveCharacterCalendarDate({
    campaignBaseDate: baseDate,
    characterHours: hours,
    config,
    anchorDate,
    anchorHours: row.calendar_anchor_hours,
  });

  const { error: updErr } = await admin
    .from("campaign_characters")
    .update({ time_offset_hours: hours, calendar_current_date: toCalendarDateJson(nextDate) } as never)
    .eq("id", id);

  if (updErr) {
    console.error("[forceCharacterTimeSync]", updErr);
    return { success: false, error: updErr.message ?? "Errore durante l'aggiornamento." };
  }

  revalidatePath(`/campaigns/${row.campaign_id}`);
  revalidatePath("/dashboard");
  return { success: true, message: "Timeline del personaggio aggiornata." };
}

/**
 * GM/Admin: imposta (o resetta) la data fantasy corrente del personaggio.
 * Se impostata, diventa la nuova ancora locale del PG.
 */
export async function setCharacterCalendarOverride(
  characterId: string,
  date: { year: number; month: number; day: number } | null
): Promise<CharacterCalendarOverrideResult> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo GM o Admin." };
  const id = characterId?.trim();
  if (!id) return { success: false, error: "Personaggio non valido." };

  const supabase = ctx.supabase;
  const admin = createSupabaseAdminClient();

  const { data: rowRaw, error: fetchErr } = await admin
    .from("campaign_characters")
    .select("id, campaign_id, time_offset_hours")
    .eq("id", id)
    .maybeSingle();
  const row = rowRaw as { id: string; campaign_id: string; time_offset_hours: number | null } | null;
  if (fetchErr || !row) {
    return { success: false, error: fetchErr?.message ?? "Personaggio non trovato." };
  }

  const { data: camp } = await supabase
    .from("campaigns")
    .select("long_calendar_config")
    .eq("id", row.campaign_id)
    .single();

  const config = normalizeFantasyCalendarConfig(
    (camp as { long_calendar_config?: Json | null } | null)?.long_calendar_config ?? DEFAULT_FANTASY_CALENDAR_CONFIG
  );
  const currentHours =
    typeof row.time_offset_hours === "number" && Number.isFinite(row.time_offset_hours)
      ? Math.max(0, Math.trunc(row.time_offset_hours))
      : 0;
  const overrideDate = date ? normalizeFantasyCalendarDate(date as unknown as Json, config) : null;

  const payload = overrideDate
    ? {
        calendar_anchor_date: toCalendarDateJson(overrideDate),
        calendar_anchor_hours: currentHours,
        calendar_current_date: toCalendarDateJson(overrideDate),
      }
    : {
        calendar_anchor_date: null,
        calendar_anchor_hours: null,
        calendar_current_date: null,
      };

  const { error: updErr } = await admin.from("campaign_characters").update(payload as never).eq("id", id);
  if (updErr) {
    console.error("[setCharacterCalendarOverride]", updErr);
    return { success: false, error: updErr.message ?? "Errore durante l'aggiornamento." };
  }

  revalidatePath(`/campaigns/${row.campaign_id}`);
  revalidatePath("/dashboard");
  return { success: true, message: overrideDate ? "Data del personaggio aggiornata." : "Override data rimosso." };
}

/**
 * GM/Admin: imposta manualmente i PE canonici della scheda personaggio.
 * Il totale compatibile del membro viene aggiornato dalla stessa transazione.
 */
export async function setCharacterExperience(
  characterId: string,
  nextXpRaw: number
): Promise<SetCharacterExperienceResult> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo GM o Admin." };

  const id = characterId?.trim();
  if (!id) return { success: false, error: "Personaggio non valido." };

  const nextXp = Number.isFinite(nextXpRaw) ? Math.max(0, Math.floor(nextXpRaw)) : 0;
  const admin = createSupabaseAdminClient({ actorId: ctx.userId });
  const { data, error } = await admin.rpc("set_character_xp_canonical" as never, {
    p_character_id: id,
    p_actor_id: ctx.userId,
    p_next_xp: nextXp,
  } as never);
  if (error) {
    const message = error.message ?? "Errore sincronizzazione PE personaggio.";
    if (message.includes("character_not_assigned")) {
      return { success: false, error: "Assegna prima il personaggio a un giocatore." };
    }
    return { success: false, error: message };
  }
  const resultRow = Array.isArray(data) ? (data[0] as { campaign_id?: string } | undefined) : undefined;
  if (!resultRow?.campaign_id) return { success: false, error: "Risultato sincronizzazione PE non valido." };

  revalidatePath(`/campaigns/${resultRow.campaign_id}`);
  revalidatePath("/dashboard");
  return { success: true, message: "PE aggiornati." };
}

/**
 * GM/Admin: aggiorna la posizione sulla griglia mondo (West Marches / mappa GM).
 */
export async function updateCharacterGridPositionAction(
  campaignId: string,
  characterId: string,
  gridX: number,
  gridY: number
): Promise<CharResult<void>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) {
    return { success: false, error: "Solo il Master può spostare i personaggi sulla mappa." };
  }

  const supabase = ctx.supabase;
  const posX = Math.trunc(gridX);
  const posY = Math.trunc(gridY);

  const { error } = await supabase
    .from("campaign_characters")
    .update({
      pos_x_grid: posX,
      pos_y_grid: posY,
      updated_at: new Date().toISOString(),
    })
    .eq("id", characterId)
    .eq("campaign_id", campaignId);

  if (error) {
    console.error("[updateCharacterGridPositionAction]", error);
    return { success: false, error: error.message ?? "Errore nell'aggiornamento della posizione." };
  }

  revalidatePath(`/campaigns/${campaignId}`);
  return { success: true };
}

/**
 * GM/Admin: aggiorna la posizione sulla griglia per piu personaggi (es. intero gruppo).
 */
export async function updateCharactersGridPositionAction(
  campaignId: string,
  characterIds: string[],
  gridX: number,
  gridY: number
): Promise<CharResult<void>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) {
    return { success: false, error: "Solo il Master può spostare i personaggi sulla mappa." };
  }
  const ids = [...new Set(characterIds.filter(Boolean))];
  if (ids.length === 0) {
    return { success: false, error: "Seleziona almeno un personaggio." };
  }

  const supabase = ctx.supabase;
  const posX = Math.trunc(gridX);
  const posY = Math.trunc(gridY);

  const { error } = await supabase
    .from("campaign_characters")
    .update({
      pos_x_grid: posX,
      pos_y_grid: posY,
      updated_at: new Date().toISOString(),
    })
    .eq("campaign_id", campaignId)
    .in("id", ids);

  if (error) {
    console.error("[updateCharactersGridPositionAction]", error);
    return { success: false, error: error.message ?? "Errore nell'aggiornamento delle posizioni." };
  }

  revalidatePath(`/campaigns/${campaignId}`);
  return { success: true };
}

/** Solo GM/Admin. Salva un PDF generato come scheda tecnica del PG. Opzionalmente aggiorna CA/PF e build (razza, classe, …) dall’anteprima. */
export async function saveGeneratedSheetToCharacter(
  campaignId: string,
  characterId: string,
  pdfBase64: string,
  fileName: string,
  combatFromSheet?: { armorClass: number; hitPoints: number } | null,
  spellcastingFromSheet?: CharacterSpellcastingMeta | null,
  buildFromSheet?: GeneratedSheetBuildMeta | null,
  characterSheet?: CharacterSheetV1 | null,
): Promise<CharResult<void>> {
  try {
    return await saveGeneratedSheetToCharacterInner(
      campaignId,
      characterId,
      pdfBase64,
      fileName,
      combatFromSheet,
      spellcastingFromSheet,
      buildFromSheet,
      characterSheet,
    );
  } catch (err) {
    console.error("[saveGeneratedSheetToCharacter]", err);
    return { success: false, error: formatSheetSaveError(err) };
  }
}

async function saveGeneratedSheetToCharacterInner(
  campaignId: string,
  characterId: string,
  pdfBase64: string,
  fileName: string,
  combatFromSheet?: { armorClass: number; hitPoints: number } | null,
  spellcastingFromSheet?: CharacterSpellcastingMeta | null,
  buildFromSheet?: GeneratedSheetBuildMeta | null,
  characterSheet?: CharacterSheetV1 | null,
): Promise<CharResult<void>> {
  const ctx = await getCurrentUserAndRole();
  if (!ctx) return { success: false, error: "Non autenticato." };
  if (!ctx.isGmOrAdmin) return { success: false, error: "Solo il Master può salvare schede tecniche." };
  const supabase = ctx.supabase;

  const cid = campaignId.trim();
  const chid = characterId.trim();
  if (!cid || !chid) return { success: false, error: "Campagna o personaggio non validi." };
  if (!pdfBase64.trim()) return { success: false, error: "PDF non valido." };
  const { data: campaignTypeRow } = await supabase.from("campaigns").select("type").eq("id", cid).maybeSingle();
  if (!campaignTypeRow || !["quest", "oneshot"].includes(String((campaignTypeRow as { type?: unknown }).type ?? ""))) {
    return { success: false, error: "Il generatore è disponibile solo per Quest e Oneshot." };
  }
  if (characterSheet && (!isCharacterSheetV1(characterSheet) || characterSheet.source !== "generator")) {
    return { success: false, error: "Scheda generata non valida." };
  }

  const { data: row, error: fetchErr } = await supabase
    .from("campaign_characters")
    .select(
      "id, campaign_id, sheet_file_path, rules_snapshot, level, character_class, class_subclass, race_slug, subclass_slug, background_slug, updated_at"
    )
    .eq("id", chid)
    .eq("campaign_id", cid)
    .single();
  if (fetchErr || !row) return { success: false, error: "Personaggio non trovato." };

  const prevLevel =
    typeof (row as { level?: number }).level === "number" && Number.isFinite((row as { level: number }).level)
      ? Math.trunc((row as { level: number }).level)
      : 1;

  let bytes: Buffer;
  try {
    bytes = Buffer.from(pdfBase64, "base64");
  } catch {
    return { success: false, error: "Impossibile decodificare il PDF." };
  }
  if (!bytes.length) return { success: false, error: "PDF vuoto." };

  let precomputedRulesSnapshot: CharacterRulesSnapshotV1 | null = null;
  if (buildFromSheet) {
    const race_slug = raceBySlug(buildFromSheet.raceSlug) ? buildFromSheet.raceSlug.trim() : null;
    const subclass_slug = normalizeSubraceForRace(race_slug, buildFromSheet.subclassSlug);
    const background_slug = backgroundBySlug(buildFromSheet.backgroundSlug)
      ? buildFromSheet.backgroundSlug.trim()
      : null;
    const character_class = buildFromSheet.characterClass.trim() || null;
    const classSubclass = buildFromSheet.classSubclass?.trim() || null;
    const genLevel = Math.trunc(buildFromSheet.level);
    const nextLevel =
      genLevel >= 1 && genLevel <= 20 ? Math.max(prevLevel, genLevel) : prevLevel;

    if (nextLevel >= 3 && !classSubclass) {
      return {
        success: false,
        error: "Dal livello 3 in poi seleziona una sottoclasse nel generatore prima di salvare.",
      };
    }

    let rules_snapshot = await recomputeCharacterRulesSnapshot({
      campaignId: cid,
      level: nextLevel,
      characterClass: character_class,
      classSubclass,
      raceSlug: race_slug,
      subclassSlug: subclass_slug,
      backgroundSlug: background_slug,
    });
    if (spellcastingFromSheet) {
      rules_snapshot = mergeSpellcastingIntoSnapshot(rules_snapshot, spellcastingFromSheet);
    }
    const merged = mergeRecomputedSnapshot(rules_snapshot, row.rules_snapshot);
    if (characterSheet) {
      merged.character_sheet = characterSheet;
      if (characterSheet.hpMax !== undefined) merged.max_hp = characterSheet.hpMax;
    }
    precomputedRulesSnapshot = merged;
  }

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "scheda-generata.pdf";
  const path = `${cid}/${randomUUID()}-${safeName}`;
  const { error: uploadErr } = await supabase.storage
    .from(CHARACTER_SHEETS_BUCKET)
    .upload(path, bytes, { contentType: "application/pdf", upsert: false });
  if (uploadErr) return { success: false, error: uploadErr.message ?? "Errore upload PDF." };

  const ac = combatFromSheet?.armorClass;
  const hp = combatFromSheet?.hitPoints;
  const updateRow: {
    sheet_file_path: string;
    armor_class?: number;
    hit_points?: number;
    rules_snapshot?: Json;
    race_slug?: string | null;
    subclass_slug?: string | null;
    character_class?: string | null;
    class_subclass?: string | null;
    background_slug?: string | null;
    level?: number;
    updated_at: string;
  } = {
    sheet_file_path: path,
    updated_at: new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString(),
  };
  if (typeof ac === "number" && Number.isFinite(ac) && ac >= 0) {
    updateRow.armor_class = Math.trunc(ac);
  }
  if (typeof hp === "number" && Number.isFinite(hp) && hp > 0) {
    updateRow.hit_points = Math.trunc(hp);
  }
  if (buildFromSheet) {
    const race_slug = raceBySlug(buildFromSheet.raceSlug) ? buildFromSheet.raceSlug.trim() : null;
    const subclass_slug = normalizeSubraceForRace(race_slug, buildFromSheet.subclassSlug);
    const background_slug = backgroundBySlug(buildFromSheet.backgroundSlug)
      ? buildFromSheet.backgroundSlug.trim()
      : null;
    const character_class = buildFromSheet.characterClass.trim() || null;
    const classSubclass = buildFromSheet.classSubclass?.trim() || null;
    const genLevel = Math.trunc(buildFromSheet.level);
    const nextLevel =
      genLevel >= 1 && genLevel <= 20 ? Math.max(prevLevel, genLevel) : prevLevel;

    if (race_slug) updateRow.race_slug = race_slug;
    updateRow.subclass_slug = subclass_slug;
    if (character_class) updateRow.character_class = character_class;
    updateRow.class_subclass = classSubclass;
    if (background_slug) updateRow.background_slug = background_slug;
    updateRow.level = nextLevel;

    if (precomputedRulesSnapshot) {
      updateRow.rules_snapshot = precomputedRulesSnapshot as unknown as Json;
    }
  } else if (spellcastingFromSheet || characterSheet) {
    const previous = row.rules_snapshot && typeof row.rules_snapshot === "object" && !Array.isArray(row.rules_snapshot)
      ? row.rules_snapshot as Record<string, unknown>
      : {};
    const parsedPrevious = parseRulesSnapshot((row as { rules_snapshot?: Json | null }).rules_snapshot ?? null);
    let next = { ...previous } as Record<string, unknown>;
    if (spellcastingFromSheet && parsedPrevious) {
      next = { ...next, ...mergeSpellcastingIntoSnapshot(parsedPrevious, spellcastingFromSheet) };
    }
    if (characterSheet) next = mergeCharacterSheetIntoSnapshot(next, characterSheet);
    const characterSpellSlots = characterSheet ? spellSlotsForRulesSnapshot(characterSheet) : undefined;
    if (characterSpellSlots !== undefined) next.spellSlots = characterSpellSlots;
    if (characterSheet?.hpMax !== undefined) next.max_hp = characterSheet.hpMax;
    updateRow.rules_snapshot = next as unknown as Json;
  }
  const { data: updated, error: updateErr } = await supabase.from("campaign_characters")
    .update(updateRow)
    .eq("id", chid)
    .eq("updated_at", row.updated_at)
    .select("id")
    .maybeSingle();
  if (updateErr) {
    await supabase.storage.from(CHARACTER_SHEETS_BUCKET).remove([path]);
    return { success: false, error: updateErr.message ?? "Errore salvataggio scheda." };
  }
  if (!updated) {
    await supabase.storage.from(CHARACTER_SHEETS_BUCKET).remove([path]);
    return { success: false, error: "Il personaggio è cambiato durante il salvataggio. Ricarica la scheda e riprova." };
  }
  revalidatePath(`/campaigns/${cid}`);
  return { success: true };
}
