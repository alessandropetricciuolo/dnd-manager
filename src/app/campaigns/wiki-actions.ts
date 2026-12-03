"use server";

import { randomUUID } from "node:crypto";
import { getWikiImages, validateWikiImageUpload, promoteWikiImage } from "@/lib/wiki/images";
import { getWikiVideos } from "@/lib/wiki/videos";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { uploadToTelegram as uploadFileToTelegram } from "@/lib/telegram-storage";
import { uploadToTelegram as uploadUrlToTelegramCdn } from "@/lib/telegram-cdn";
import {
  syncEntityPermissions,
  parseAllowedUserIds,
  parseAllowedPartyIds,
  resolveAllowedUserIdsFromParties,
} from "@/lib/entity-permissions";
import { type WikiEntityType, WIKI_ENTITY_TYPES } from "@/lib/wiki/entity-types";
import {
  generateContextualText,
  type WikiGeneratorEntityType,
  type WikiAiTextGeneration,
} from "@/lib/ai/generator";
import { parseSafeExternalUrl } from "@/lib/security/url";
import {
  deleteCampaignMemorySource,
  syncWikiEntityToCampaignMemory,
} from "@/lib/campaign-memory-indexer";
import { mergeRelationsWithTextReferences } from "@/lib/wiki/wiki-relationship-sync";
import { normalizeImageUrl } from "@/lib/image-url";
import { assertCanManageAdminContent, isGlobalAdmin, logAdminContentTransition, resolveAdminContentAccess } from "@/lib/admin-content";
import { resolveAdminOnlyTransition } from "@/lib/admin-content/transitions";
import { getWikiContentBody, getWikiContentDescription } from "@/lib/wiki/content";
import { getRequestAuthContext } from "@/utils/supabase/request-auth-context";

export type { WikiGeneratorEntityType, WikiAiTextGeneration } from "@/lib/ai/generator";

async function appendWikiGalleryFiles(formData: FormData, attributes: Record<string, unknown>) {
  const uploadError = validateWikiImageUpload(formData);
  if (uploadError) throw new Error(uploadError);
  const galleryFiles = formData.getAll("gallery_images").filter((value): value is File => value instanceof File && value.size > 0);
  const images = getWikiImages(attributes);
  if (images.length + galleryFiles.length > 50) throw new Error("Massimo 50 immagini aggiuntive per voce.");
  for (const file of galleryFiles) {
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) || file.size > 4 * 1024 * 1024) {
    throw new Error("Usa immagini JPG, PNG, WebP o GIF fino a 4 MB.");
    }
  }
  for (const file of galleryFiles) {
    const fileId = await uploadFileToTelegram(file);
    images.push({ id: randomUUID(), url: `/api/tg-image/${fileId}`, title: file.name.replace(/\.[^.]+$/, "") });
  }
  attributes.images = images;

}

const VISIBILITY_VALUES = ["public", "secret", "selective"] as const;
type Visibility = (typeof VISIBILITY_VALUES)[number];
const CAMPAIGNS_BUCKET = "campaigns";
const CAMPAIGNS_PUBLIC_SEGMENT = "/storage/v1/object/public/campaigns/";

export type CreateEntityResult = {
  success: boolean;
  message: string;
  id?: string;
};

function extractCampaignsPathFromPublicUrl(imageUrl: string): string | null {
  const raw = imageUrl.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const idx = url.pathname.indexOf(CAMPAIGNS_PUBLIC_SEGMENT);
    if (idx < 0) return null;
    const path = decodeURIComponent(url.pathname.slice(idx + CAMPAIGNS_PUBLIC_SEGMENT.length)).replace(/^\/+/, "");
    return path || null;
  } catch {
    return null;
  }
}

function parseAttributes(formData: FormData): Record<string, unknown> {
  const raw = formData.get("attributes") as string | null;
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // ignore
    }
  }
  return {};
}

function parseTags(formData: FormData): string[] {
  const raw = formData.get("tags") as string | null;
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter(Boolean);
    }
  } catch {
    // ignore
  }
  return [];
}

export type RelationFormRow = { targetType: "wiki" | "map"; targetId: string; label: string };

function parseRelations(formData: FormData): RelationFormRow[] {
  const raw = formData.get("relations") as string | null;
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (r): r is RelationFormRow =>
          r != null &&
          typeof r === "object" &&
          (r.targetType === "wiki" || r.targetType === "map") &&
          typeof r.targetId === "string" &&
          r.targetId.trim() !== "" &&
          typeof r.label === "string"
      )
      .map((r) => ({ targetType: r.targetType, targetId: r.targetId.trim(), label: (r.label ?? "").trim() }));
  } catch {
    return [];
  }
}

/** Se la migration `include_in_campaign_ai_memory` non è ancora su Supabase, PostgREST rifiuta il payload. */
function isMissingWikiAiMemoryColumnError(err: { message?: string } | null | undefined): boolean {
  const m = (err?.message ?? "").toLowerCase();
  return (
    m.includes("include_in_campaign_ai_memory") &&
    (m.includes("schema cache") || m.includes("could not find") || m.includes("column"))
  );
}

function isMissingWikiLinkedMissionColumnError(err: { message?: string } | null | undefined): boolean {
  const m = (err?.message ?? "").toLowerCase();
  return (
    m.includes("linked_mission_id") &&
    (m.includes("schema cache") || m.includes("could not find") || m.includes("column"))
  );
}

async function resolveLinkedMissionIdForLongCampaign(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  campaignId: string,
  raw: string
): Promise<{ id: string | null } | { error: string }> {
  const trimmed = raw.trim();
  if (!trimmed) return { id: null };
  const { data: row, error } = await supabase
    .from("campaign_missions")
    .select("id")
    .eq("id", trimmed)
    .eq("campaign_id", campaignId)
    .maybeSingle();
  if (error || !row) return { error: "Missione non trovata in questa campagna." };
  return { id: trimmed };
}

export async function createEntity(
  campaignId: string,
  formData: FormData
): Promise<CreateEntityResult> {
  const title = (formData.get("title") as string | null)?.trim();
  const type = (formData.get("type") as string | null)?.trim();
  const content = (formData.get("content") as string | null)?.trim() ?? "";
  const visibilityRaw = (formData.get("visibility") as string | null)?.trim() || "public";
  const visibility: Visibility = VISIBILITY_VALUES.includes(visibilityRaw as Visibility) ? visibilityRaw as Visibility : "public";
  const isSecret = visibility === "secret";
  const allowedUserIds = parseAllowedUserIds(formData, "allowed_user_ids");
  const allowedPartyIds = parseAllowedPartyIds(formData, "allowed_party_ids");
  const imageFile = formData.get("image") as File | null;
  const imageUrlRaw = (formData.get("image_url") as string | null)?.trim() || null;
  let imageUrl =
    imageUrlRaw && imageUrlRaw.startsWith("http")
      ? parseSafeExternalUrl(imageUrlRaw)
      : imageUrlRaw;
  const attributes = parseAttributes(formData);
  const sortOrderRaw = formData.get("sort_order") as string | null;
  const sortOrder = sortOrderRaw != null && sortOrderRaw !== "" ? parseInt(sortOrderRaw, 10) : null;
  const isCore = formData.get("is_core") === "on" || formData.get("is_core") === "true";
  const xpRaw = (formData.get("xp_value") as string | null)?.trim() ?? "";
  const xpValue = xpRaw ? Math.max(0, parseInt(xpRaw, 10) || 0) : 0;
  const tags = parseTags(formData);
  const relations = parseRelations(formData);
  const adminOnlyRequested = formData.get("admin_only") === "on" || formData.get("admin_only") === "true";
  const saveAccessRaw = formData.get("saveAccess");
  if (saveAccessRaw) {
    try {
      const saveAccess = JSON.parse(String(saveAccessRaw)) as { choice?: string };
      if (saveAccess.choice !== "secret" && saveAccess.choice !== "admin_only") return { success: false, message: "Scegli Secret o Solo Admin prima di salvare." };
      if (saveAccess.choice === "admin_only" && !adminOnlyRequested) return { success: false, message: "La scelta Solo Admin deve essere confermata nel controllo server." };
    } catch { return { success: false, message: "Scelta accesso IA non valida." }; }
  }

  if (!title) {
    return { success: false, message: "Il titolo è obbligatorio." };
  }
  if (!type || !WIKI_ENTITY_TYPES.includes(type as WikiEntityType)) {
    return { success: false, message: "Seleziona un tipo valido." };
  }
  if (!campaignId) {
    return { success: false, message: "Campagna non valida." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const accessResult = await resolveAdminContentAccess(supabase as never);
    if (!accessResult.ok) return { success: false, message: "Autorizzazione non verificabile." };
    if (adminOnlyRequested) {
      try { await assertCanManageAdminContent(accessResult.access, campaignId, supabase as never); }
      catch { return { success: false, message: "Solo un Admin può creare contenuti Solo Admin in una campagna abilitata." }; }
    }
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { success: false, message: "Devi essere autenticato." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    if (profile?.role !== "gm" && profile?.role !== "admin") {
      return { success: false, message: "Non autorizzato. Solo GM e Admin possono creare entità wiki." };
    }

    if (imageFile && imageFile instanceof File && imageFile.size > 0) {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (!allowedTypes.includes(imageFile.type)) {
        return {
          success: false,
          message: "Formato immagine non supportato. Usa JPG, PNG, WebP o GIF.",
        };
      }
      try {
        const fileId = await uploadFileToTelegram(imageFile);
        imageUrl = `/api/tg-image/${fileId}`;
      } catch (uploadErr) {
        console.error("[createEntity] Telegram upload", uploadErr);
        return {
          success: false,
          message: uploadErr instanceof Error ? uploadErr.message : "Errore durante il caricamento dell'immagine.",
        };
      }
    }

    // Se arriva un URL temporaneo dal bucket pubblico `campaigns`,
    // trasferiscilo su Telegram (CDN definitivo) e poi elimina il file da Supabase.
    if (imageUrlRaw && imageUrlRaw.startsWith("http") && !imageUrl) {
      return { success: false, message: "URL immagine non valido o non consentito." };
    }
    if (!imageFile?.size && imageUrl) {
      const campaignsPath = extractCampaignsPathFromPublicUrl(imageUrl);
      if (campaignsPath) {
        try {
          const telegramFileId = await uploadUrlToTelegramCdn(imageUrl, title);
          imageUrl = `/api/tg-image/${telegramFileId}`;

          const { error: removeErr } = await supabase.storage.from(CAMPAIGNS_BUCKET).remove([campaignsPath]);
          if (removeErr) {
            console.error("[createEntity] campaigns temp cleanup", removeErr);
          }
        } catch (transferErr) {
          console.error("[createEntity] transfer temp image -> Telegram", transferErr);
          return {
            success: false,
            message:
              transferErr instanceof Error
                ? transferErr.message
                : "Errore nel trasferimento immagine temporanea verso Telegram.",
          };
        }
      }
    }

    delete attributes.videos;
    try { await appendWikiGalleryFiles(formData, attributes); }
    catch (error) { return { success: false, message: error instanceof Error ? error.message : "Errore nel caricamento della galleria." }; }

    const insertPayload: Record<string, unknown> = {
      campaign_id: campaignId,
      name: title,
      type: type as WikiEntityType,
      content: { body: content },
      is_secret: isSecret || adminOnlyRequested,
      visibility: adminOnlyRequested ? "secret" : visibility,
      admin_only: adminOnlyRequested,
      image_url: imageUrl,
      attributes: Object.keys(attributes).length ? attributes : {},
      tags: tags.length ? tags : [],
    };
    if (sortOrder != null && !Number.isNaN(sortOrder)) {
      insertPayload.sort_order = sortOrder;
    }
    const { data: camp } = await supabase.from("campaigns").select("type").eq("id", campaignId).single();
    let includeInAiMemory = false;
    if (camp?.type === "long" && (type === "npc" || type === "monster")) {
      insertPayload.is_core = isCore;
      insertPayload.global_status = "alive";
    }
    if (camp?.type === "long") {
      includeInAiMemory =
        formData.get("include_in_campaign_ai_memory") === "on" ||
        formData.get("include_in_campaign_ai_memory") === "true";
      insertPayload.include_in_campaign_ai_memory = includeInAiMemory;
      const rawMission = (formData.get("linked_mission_id") as string | null)?.trim() ?? "";
      const missionRes = await resolveLinkedMissionIdForLongCampaign(supabase, campaignId, rawMission);
      if ("error" in missionRes) {
        return { success: false, message: missionRes.error };
      }
      insertPayload.linked_mission_id = missionRes.id;
    }
    if (type === "monster") {
      insertPayload.xp_value = xpValue;
    }

    let insertPayloadMutable: Record<string, unknown> = insertPayload;
    let insertRes = await supabase.from("wiki_entities").insert(insertPayloadMutable).select("id").single();

    if (
      insertRes.error &&
      "include_in_campaign_ai_memory" in insertPayloadMutable &&
      isMissingWikiAiMemoryColumnError(insertRes.error)
    ) {
      const { include_in_campaign_ai_memory: _d, ...rest } = insertPayloadMutable;
      insertPayloadMutable = rest;
      insertRes = await supabase.from("wiki_entities").insert(insertPayloadMutable).select("id").single();
    }
    if (
      insertRes.error &&
      "linked_mission_id" in insertPayloadMutable &&
      isMissingWikiLinkedMissionColumnError(insertRes.error)
    ) {
      const { linked_mission_id: _lm, ...rest } = insertPayloadMutable;
      insertPayloadMutable = rest;
      insertRes = await supabase.from("wiki_entities").insert(insertPayloadMutable).select("id").single();
    }

    const { data: inserted, error } = insertRes;

    if (error || !inserted) {
      console.error("[createEntity]", error);
      return {
        success: false,
        message: error?.message ?? "Errore durante la creazione.",
      };
    }
    if (adminOnlyRequested) logAdminContentTransition({ action: "create", access: accessResult.access, campaignId, entityType: "wiki", entityId: inserted.id });

    if (!adminOnlyRequested && visibility === "selective") {
      const partyUserIds = await resolveAllowedUserIdsFromParties(supabase, campaignId, allowedPartyIds);
      const mergedUserIds = [...new Set([...allowedUserIds, ...partyUserIds])];
      const { error: permError } = await syncEntityPermissions(
        supabase,
        campaignId,
        "wiki",
        inserted.id,
        mergedUserIds
      );
      if (permError) console.error("[createEntity] entity_permissions", permError);
    }

    const mergedRelations = await mergeRelationsWithTextReferences(
      supabase,
      campaignId,
      inserted.id,
      relations,
      content,
      attributes
    );

    for (const rel of mergedRelations) {
      const payload: Record<string, unknown> = {
        campaign_id: campaignId,
        source_id: inserted.id,
        label: rel.label || "—",
      };
      if (rel.targetType === "wiki") {
        if (rel.targetId !== inserted.id) {
          payload.target_id = rel.targetId;
          payload.target_map_id = null;
          const { error: relErr } = await supabase.from("wiki_relationships").insert(payload);
          if (relErr) console.error("[createEntity] relation insert", relErr);
        }
      } else {
        payload.target_id = null;
        payload.target_map_id = rel.targetId;
        const { error: relErr } = await supabase.from("wiki_relationships").insert(payload);
        if (relErr) console.error("[createEntity] relation insert", relErr);
      }
    }

    let memoryChunkCount = 0;
    try {
      const admin = createSupabaseAdminClient();
      memoryChunkCount = await syncWikiEntityToCampaignMemory(admin, inserted.id, { campaignId });
    } catch (memoryErr) {
      console.error("[createEntity] campaign memory sync", memoryErr);
    }

    revalidatePath(`/campaigns/${campaignId}`);
    revalidatePath(`/campaigns/${campaignId}/gm-only/concept-map`);
    let message = "Entità creata!";
    if (camp?.type === "long" && includeInAiMemory) {
      message +=
        memoryChunkCount > 0
          ? ` Indicizzata nella memoria campagna (${memoryChunkCount} chunk).`
          : " Memoria campagna: nessun contenuto indicizzabile (testo vuoto?).";
    }
    return { success: true, message, id: inserted.id };
  } catch (err) {
    console.error("[createEntity]", err);
    return {
      success: false,
      message: "Si è verificato un errore imprevisto. Riprova.",
    };
  }
}

export type UpdateEntityResult = { success: boolean; message: string };

export async function updateEntity(
  entityId: string,
  campaignId: string,
  formData: FormData
): Promise<UpdateEntityResult> {
  const title = (formData.get("title") as string | null)?.trim();
  const type = (formData.get("type") as string | null)?.trim();
  const content = (formData.get("content") as string | null)?.trim() ?? "";
  const visibilityRaw = (formData.get("visibility") as string | null)?.trim() || null;
  const visibility: Visibility | null = visibilityRaw && VISIBILITY_VALUES.includes(visibilityRaw as Visibility) ? visibilityRaw as Visibility : null;
  const isSecret = visibility === "secret" || (visibility === null && formData.get("is_secret") === "on");
  const allowedUserIds = parseAllowedUserIds(formData, "allowed_user_ids");
  const allowedPartyIds = parseAllowedPartyIds(formData, "allowed_party_ids");
  const imageFile = formData.get("image") as File | null;
  const imageUrlFromFormRaw = (formData.get("image_url") as string | null)?.trim() || null;
  const imageUrlFromForm =
    imageUrlFromFormRaw && imageUrlFromFormRaw.startsWith("http")
      ? parseSafeExternalUrl(imageUrlFromFormRaw)
      : imageUrlFromFormRaw;
  const removeImage = formData.get("remove_image") === "on" || formData.get("remove_image") === "true";
  const attributes = parseAttributes(formData);
  const sortOrderRaw = formData.get("sort_order") as string | null;
  const sortOrder = sortOrderRaw != null && sortOrderRaw !== "" ? parseInt(sortOrderRaw, 10) : null;
  const isCore = formData.get("is_core") === "on" || formData.get("is_core") === "true";
  const xpRaw = (formData.get("xp_value") as string | null)?.trim() ?? "";
  const xpValue = xpRaw ? Math.max(0, parseInt(xpRaw, 10) || 0) : 0;
  const tags = parseTags(formData);
  const relations = parseRelations(formData);
  const adminOnlyRequested = formData.get("admin_only") === "on" || formData.get("admin_only") === "true";
  const releaseAdminOnly = formData.get("release_admin_only") === "on" || formData.get("release_admin_only") === "true";
  if (adminOnlyRequested && releaseAdminOnly) return { success: false, message: "Intenti Solo Admin conflittuali." };

  if (!title) {
    return { success: false, message: "Il titolo è obbligatorio." };
  }
  if (!type || !WIKI_ENTITY_TYPES.includes(type as WikiEntityType)) {
    return { success: false, message: "Seleziona un tipo valido." };
  }
  if (!entityId || !campaignId) {
    return { success: false, message: "Entità non valida." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const accessResult = await resolveAdminContentAccess(supabase as never);
    if (!accessResult.ok) return { success: false, message: "Autorizzazione non verificabile." };
    if (adminOnlyRequested) {
      try { await assertCanManageAdminContent(accessResult.access, campaignId, supabase as never); }
      catch { return { success: false, message: "Solo un Admin può cambiare lo stato Solo Admin in una campagna abilitata." }; }
    }
    if (releaseAdminOnly && !isGlobalAdmin(accessResult.access)) return { success: false, message: "Solo un Admin può rilasciare questo contenuto." };
    const { data: currentEntity, error: currentEntityError } = await supabase.from("wiki_entities").select("admin_only, attributes, updated_at").eq("id", entityId).eq("campaign_id", campaignId).maybeSingle();
    if (currentEntityError || !currentEntity) return { success: false, message: "Impossibile verificare lo stato della voce Wiki." };
    const transition = resolveAdminOnlyTransition({ currentAdminOnly: Boolean((currentEntity as { admin_only?: boolean } | null)?.admin_only), protect: adminOnlyRequested, release: releaseAdminOnly });
    if (!transition.ok) return { success: false, message: transition.reason === "release_requires_protected" ? "Il contenuto non è Solo Admin: nessun rilascio eseguito." : "Intenti Solo Admin conflittuali." };
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { success: false, message: "Devi essere autenticato." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    if (profile?.role !== "gm" && profile?.role !== "admin") {
      return { success: false, message: "Solo GM e Admin possono modificare le voci wiki." };
    }

    let imageUrl: string | null | undefined = undefined;
    if (removeImage) {
      imageUrl = null;
    } else if (imageFile && imageFile instanceof File && imageFile.size > 0) {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
      if (!allowedTypes.includes(imageFile.type)) {
        return {
          success: false,
          message: "Formato immagine non supportato. Usa JPG, PNG, WebP o GIF.",
        };
      }
      try {
        const fileId = await uploadFileToTelegram(imageFile);
        imageUrl = `/api/tg-image/${fileId}`;
      } catch (uploadErr) {
        console.error("[updateEntity] Telegram upload", uploadErr);
        return {
          success: false,
          message: uploadErr instanceof Error ? uploadErr.message : "Errore durante il caricamento dell'immagine.",
        };
      }
    } else if (imageUrlFromForm) {
      const campaignsPath = extractCampaignsPathFromPublicUrl(imageUrlFromForm);
      if (campaignsPath) {
        try {
          const telegramFileId = await uploadUrlToTelegramCdn(imageUrlFromForm, title);
          imageUrl = `/api/tg-image/${telegramFileId}`;
          const { error: removeErr } = await supabase.storage.from(CAMPAIGNS_BUCKET).remove([campaignsPath]);
          if (removeErr) {
            console.error("[updateEntity] campaigns temp cleanup", removeErr);
          }
        } catch (transferErr) {
          console.error("[updateEntity] transfer temp image -> Telegram", transferErr);
          return {
            success: false,
            message:
              transferErr instanceof Error
                ? transferErr.message
                : "Errore nel trasferimento immagine temporanea verso Telegram.",
          };
        }
      } else {
        imageUrl = imageUrlFromForm;
      }
    }
    if (imageUrlFromFormRaw && imageUrlFromFormRaw.startsWith("http") && !imageUrlFromForm) {
      return { success: false, message: "URL immagine non valido o non consentito." };
    }

    // Video attachments are managed independently by the verified R2 upload actions.
    attributes.videos = getWikiVideos((currentEntity as { attributes?: Record<string, unknown> }).attributes);
    if (!("images" in attributes)) attributes.images = getWikiImages((currentEntity as { attributes?: Record<string, unknown> }).attributes);
    try { await appendWikiGalleryFiles(formData, attributes); }
    catch (error) { return { success: false, message: error instanceof Error ? error.message : "Errore nel caricamento della galleria." }; }

    const updatePayload: Record<string, unknown> = {
      name: title,
      type: type as WikiEntityType,
      content: { body: content },
      is_secret: isSecret,
      attributes: Object.keys(attributes).length ? attributes : {},
      tags: tags,
    };
    if (transition.intent !== "none") {
      updatePayload.admin_only = transition.nextAdminOnly;
      if (adminOnlyRequested) updatePayload.visibility = "secret";
    }
    if (visibility !== null) {
      updatePayload.visibility = visibility;
    }
    if (adminOnlyRequested) {
      updatePayload.admin_only = true;
      updatePayload.visibility = "secret";
    }
    if (imageUrl !== undefined) updatePayload.image_url = imageUrl;
    if (sortOrder != null && !Number.isNaN(sortOrder)) {
      updatePayload.sort_order = sortOrder;
    } else {
      updatePayload.sort_order = null;
    }

    const { data: campaign } = await supabase
      .from("campaigns")
      .select("type")
      .eq("id", campaignId)
      .single();
    if (campaign?.type === "long" && (type === "npc" || type === "monster")) {
      updatePayload.is_core = isCore;
      if (!isCore) updatePayload.global_status = "alive";
    }
    if (type === "monster") {
      updatePayload.xp_value = xpValue;
    }

    let includeInAiMemory = false;
    if (campaign?.type === "long") {
      includeInAiMemory =
        formData.get("include_in_campaign_ai_memory") === "on" ||
        formData.get("include_in_campaign_ai_memory") === "true";
      updatePayload.include_in_campaign_ai_memory = includeInAiMemory;
      const rawMission = (formData.get("linked_mission_id") as string | null)?.trim() ?? "";
      const missionRes = await resolveLinkedMissionIdForLongCampaign(supabase, campaignId, rawMission);
      if ("error" in missionRes) {
        return { success: false, message: missionRes.error };
      }
      updatePayload.linked_mission_id = missionRes.id;
    }

    let updatePayloadMutable: Record<string, unknown> = updatePayload;
    let updateRes = await supabase
      .from("wiki_entities")
      .update(updatePayloadMutable)
      .eq("id", entityId)
      .eq("campaign_id", campaignId)
      .eq("updated_at", currentEntity.updated_at)
      .select("id");

    if (
      updateRes.error &&
      "include_in_campaign_ai_memory" in updatePayloadMutable &&
      isMissingWikiAiMemoryColumnError(updateRes.error)
    ) {
      const { include_in_campaign_ai_memory: _d, ...rest } = updatePayloadMutable;
      updatePayloadMutable = rest;
      updateRes = await supabase
        .from("wiki_entities")
        .update(updatePayloadMutable)
        .eq("id", entityId)
        .eq("campaign_id", campaignId)
      .eq("updated_at", currentEntity.updated_at)
      .select("id");
    }
    if (
      updateRes.error &&
      "linked_mission_id" in updatePayloadMutable &&
      isMissingWikiLinkedMissionColumnError(updateRes.error)
    ) {
      const { linked_mission_id: _lm, ...rest } = updatePayloadMutable;
      updatePayloadMutable = rest;
      updateRes = await supabase
        .from("wiki_entities")
        .update(updatePayloadMutable)
        .eq("id", entityId)
        .eq("campaign_id", campaignId)
      .eq("updated_at", currentEntity.updated_at)
      .select("id");
    }

    const { error } = updateRes;

    if (error) {
      console.error("[updateEntity]", error);
      return {
        success: false,
        message: error.message ?? "Errore durante l'aggiornamento.",
      };
    }
    if (!updateRes.data?.length) return { success: false, message: "La voce è stata modificata. Aggiorna la pagina e riprova." };
    if (transition.intent !== "none") logAdminContentTransition({ action: transition.intent, access: accessResult.access, campaignId, entityType: "wiki", entityId });

    if (visibility !== null) {
      const partyUserIds =
        visibility === "selective"
          ? await resolveAllowedUserIdsFromParties(supabase, campaignId, allowedPartyIds)
          : [];
      const mergedUserIds = [...new Set([...allowedUserIds, ...partyUserIds])];
      const { error: permError } = await syncEntityPermissions(
        supabase,
        campaignId,
        "wiki",
        entityId,
        visibility === "selective" ? mergedUserIds : []
      );
      if (permError) console.error("[updateEntity] entity_permissions", permError);
    }

    await supabase
      .from("wiki_relationships")
      .delete()
      .eq("campaign_id", campaignId)
      .eq("source_id", entityId);

    const mergedRelations = await mergeRelationsWithTextReferences(
      supabase,
      campaignId,
      entityId,
      relations,
      content,
      attributes
    );

    for (const rel of mergedRelations) {
      const payload: Record<string, unknown> = {
        campaign_id: campaignId,
        source_id: entityId,
        label: rel.label || "—",
      };
      if (rel.targetType === "wiki") {
        if (rel.targetId !== entityId) {
          payload.target_id = rel.targetId;
          payload.target_map_id = null;
          await supabase.from("wiki_relationships").insert(payload);
        }
      } else {
        payload.target_id = null;
        payload.target_map_id = rel.targetId;
        await supabase.from("wiki_relationships").insert(payload);
      }
    }

    let memoryChunkCount = 0;
    try {
      const admin = createSupabaseAdminClient();
      memoryChunkCount = await syncWikiEntityToCampaignMemory(admin, entityId, { campaignId });
    } catch (memoryErr) {
      console.error("[updateEntity] campaign memory sync", memoryErr);
    }

    revalidatePath(`/campaigns/${campaignId}`);
    revalidatePath(`/campaigns/${campaignId}/wiki/${entityId}`);
    revalidatePath(`/campaigns/${campaignId}/gm-only/concept-map`);
    let message = "Voce aggiornata!";
    if (campaign?.type === "long" && includeInAiMemory) {
      message +=
        memoryChunkCount > 0
          ? ` Indicizzata nella memoria campagna (${memoryChunkCount} chunk).`
          : " Memoria campagna: nessun contenuto indicizzabile (testo vuoto?).";
    }
    return { success: true, message };
  } catch (err) {
    console.error("[updateEntity]", err);
    return {
      success: false,
      message: "Si è verificato un errore imprevisto. Riprova.",
    };
  }
}

export type DeleteEntityResult = { success: boolean; message: string };

/** Elimina una voce wiki. Solo GM e Admin. Rimuove prima i record in explorations collegati. */
export async function deleteEntity(
  entityId: string,
  campaignId: string
): Promise<DeleteEntityResult> {
  if (!entityId || !campaignId) {
    return { success: false, message: "Voce o campagna non valida." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { success: false, message: "Devi essere autenticato." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    if (profile?.role !== "gm" && profile?.role !== "admin") {
      return { success: false, message: "Solo GM e Admin possono eliminare le voci wiki." };
    }

    const { data: existing } = await supabase
      .from("wiki_entities")
      .select("id")
      .eq("id", entityId)
      .eq("campaign_id", campaignId)
      .maybeSingle();
    if (!existing) {
      return { success: false, message: "Voce non trovata." };
    }

    await supabase.from("explorations").delete().eq("entity_id", entityId);
    const { error: deleteError } = await supabase
      .from("wiki_entities")
      .delete()
      .eq("id", entityId)
      .eq("campaign_id", campaignId);

    if (deleteError) {
      console.error("[deleteEntity]", deleteError);
      return {
        success: false,
        message: deleteError.message ?? "Errore durante l'eliminazione.",
      };
    }

    try {
      const admin = createSupabaseAdminClient();
      await deleteCampaignMemorySource(admin, campaignId, "wiki", entityId);
    } catch (memoryErr) {
      console.error("[deleteEntity] campaign memory delete", memoryErr);
    }

    revalidatePath(`/campaigns/${campaignId}`);
    revalidatePath(`/campaigns/${campaignId}/wiki/${entityId}`);
    return { success: true, message: "Voce eliminata." };
  } catch (err) {
    console.error("[deleteEntity]", err);
    return {
      success: false,
      message: "Si è verificato un errore imprevisto. Riprova.",
    };
  }
}

export async function setWikiEntityArchived(
  entityId: string,
  campaignId: string,
  archived: boolean,
): Promise<{ success: boolean; message: string }> {
  if (!entityId || !campaignId) {
    return { success: false, message: "Voce o campagna non valida." };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: access, error: accessError } = await supabase.rpc(
      "can_manage_campaign_as_gm",
      { p_campaign_id: campaignId },
    );
    if (accessError || !access) {
      return { success: false, message: "Solo GM e Admin possono archiviare le voci Wiki." };
    }

    let query = supabase
      .from("wiki_entities")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("id", entityId)
      .eq("campaign_id", campaignId);
    query = archived
      ? query.is("archived_at", null)
      : query.not("archived_at", "is", null);

    const { data, error } = await query.select("id").maybeSingle();
    if (error) {
      console.error("[setWikiEntityArchived]", error);
      return { success: false, message: "Impossibile aggiornare l'archivio della voce." };
    }
    if (!data) {
      return { success: false, message: "La voce è già in questo stato o non è più disponibile." };
    }

    revalidatePath(`/campaigns/${campaignId}`);
    revalidatePath(`/campaigns/${campaignId}/wiki/${entityId}`);
    return { success: true, message: archived ? "Voce archiviata." : "Voce ripristinata." };
  } catch (err) {
    console.error("[setWikiEntityArchived]", err);
    return { success: false, message: "Si è verificato un errore imprevisto. Riprova." };
  }
}

/** Imposta lo stato globale (alive/dead) di un NPC/Mostro core. Solo campagne Long, solo entità con is_core = true. */
export async function setWikiEntityGlobalStatus(
  entityId: string,
  campaignId: string,
  status: "alive" | "dead"
): Promise<{ success: boolean; message: string }> {
  if (!entityId || !campaignId) {
    return { success: false, message: "Entità o campagna non valida." };
  }
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, message: "Devi essere autenticato." };
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    if (profile?.role !== "gm" && profile?.role !== "admin") {
      return { success: false, message: "Solo il Master può modificare lo stato." };
    }
    const { data: campaign } = await supabase
      .from("campaigns")
      .select("type")
      .eq("id", campaignId)
      .single();
    if (campaign?.type !== "long") {
      return { success: true, message: "Ignorato (solo campagne Long)." };
    }
    const { data: entity } = await supabase
      .from("wiki_entities")
      .select("id, is_core, type")
      .eq("id", entityId)
      .eq("campaign_id", campaignId)
      .single();
    if (!entity || !(entity as { is_core?: boolean }).is_core) {
      return { success: false, message: "Solo gli NPC/Mostri contrassegnati come Core hanno stato globale." };
    }
    const { error } = await supabase
      .from("wiki_entities")
      .update({ global_status: status })
      .eq("id", entityId)
      .eq("campaign_id", campaignId);
    if (error) {
      console.error("[setWikiEntityGlobalStatus]", error);
      return { success: false, message: error.message ?? "Errore nell'aggiornamento." };
    }
    try {
      const admin = createSupabaseAdminClient();
      await syncWikiEntityToCampaignMemory(admin, entityId, { campaignId });
    } catch (memoryErr) {
      console.error("[setWikiEntityGlobalStatus] campaign memory sync", memoryErr);
    }
    revalidatePath(`/campaigns/${campaignId}`);
    revalidatePath(`/campaigns/${campaignId}/wiki/${entityId}`);
    return { success: true, message: status === "dead" ? "Segnato come morto." : "Segnato come vivo." };
  } catch (err) {
    console.error("[setWikiEntityGlobalStatus]", err);
    return { success: false, message: "Errore imprevisto." };
  }
}

export type WikiEntity = {
  id: string;
  campaign_id: string;
  name: string;
  type: string;
  content: { body?: string } | null;
  image_url: string | null;
  /** file_id Telegram usato come fallback se image_url (Drive) fallisce. */
  telegram_fallback_id?: string | null;
  is_secret: boolean;
  visibility?: string;
  admin_only?: boolean;
  attributes: Record<string, unknown> | null;
  sort_order: number | null;
  is_core?: boolean;
  global_status?: "alive" | "dead";
  xp_value?: number | null;
  tags?: string[] | null;
  /** Campagne long: voce inclusa nel contesto IA per generazioni wiki successive. */
  include_in_campaign_ai_memory?: boolean;
  /** Campagne long: missione di riferimento (filtraggi GM screen / wiki). */
  linked_mission_id?: string | null;
  archived_at?: string | null;
  is_campaign_document?: boolean;
  created_at: string;
  updated_at: string;
};

export type WikiReaderDetail = {
  description: string;
  contentBody: string;
  attributes: Record<string, unknown> | null;
  imageUrl: string | null;
  telegramFallbackId: string | null;
};

/** Chiavi negli attributes che i Player non devono mai ricevere (né in UI né in risposta di rete). */
const SENSITIVE_ATTRIBUTE_KEYS = ["loot", "combat_stats", "relationships", "gm_notes"] as const;

function sanitizeEntityForPlayer(entity: WikiEntity): WikiEntity {
  const raw = entity.attributes ?? {};
  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (SENSITIVE_ATTRIBUTE_KEYS.includes(k as (typeof SENSITIVE_ATTRIBUTE_KEYS)[number])) continue;
    sanitized[k] = v;
  }
  const { include_in_campaign_ai_memory: _mem, ...rest } = entity;
  return {
    ...rest,
    attributes: Object.keys(sanitized).length ? sanitized : {},
  };
}

/** Recupera un'entità. Player: visibile in base a visibility (public/selective/secret); i dati sensibili vengono rimossi. GM/Admin vedono tutto. */
export async function getEntity(
  entityId: string,
  campaignId: string
): Promise<WikiEntity | null> {
  try {
    const { supabase, user, profile } = await getRequestAuthContext();
    if (!user) return null;

    const isGmOrAdmin = profile?.role === "gm" || profile?.role === "admin";
    const isAdmin = profile?.role === "admin";

    let entityQuery = supabase
      .from("wiki_entities")
      .select("*")
      .eq("id", entityId)
      .eq("campaign_id", campaignId);
    if (!isAdmin) entityQuery = entityQuery.eq("admin_only", false);
    const { data: entity, error } = await entityQuery.single();

    if (error || !entity) return null;

    const wikiEntity = entity as WikiEntity;

    if (wikiEntity.is_campaign_document && !isAdmin) return null;
    if (isGmOrAdmin) return wikiEntity;
    if (wikiEntity.archived_at) return null;

    const visibility = wikiEntity.visibility ?? (wikiEntity.is_secret ? "secret" : "public");
    if (visibility === "public") return sanitizeEntityForPlayer(wikiEntity);
    if (visibility === "selective") {
      const { data: perm } = await supabase
        .from("entity_permissions")
        .select("id")
        .eq("campaign_id", campaignId)
        .eq("entity_type", "wiki")
        .eq("entity_id", entityId)
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();
      return perm ? sanitizeEntityForPlayer(wikiEntity) : null;
    }

    const { data: exploration } = await supabase
      .from("explorations")
      .select("id")
      .eq("player_id", user.id)
      .eq("entity_id", entityId)
      .limit(1)
      .maybeSingle();
    return exploration ? sanitizeEntityForPlayer(wikiEntity) : null;
  } catch {
    return null;
  }
}

/** Fetch full reader data only after the user selects an entry in the Wiki index. */
export async function getWikiReaderDetail(
  entityId: string,
  campaignId: string
): Promise<WikiReaderDetail | null> {
  const entity = await getEntity(entityId, campaignId);
  if (!entity) return null;
  return {
    description: getWikiContentDescription(entity.content),
    contentBody: getWikiContentBody(entity.content),
    attributes: entity.attributes ?? {},
    imageUrl: entity.image_url ?? null,
    telegramFallbackId: entity.telegram_fallback_id ?? null,
  };
}

/** Per GM Screen Initiative Tracker: lista mostri della campagna con nome e HP (da combat_stats). Solo GM/Admin. Restituisce anche is_core e global_status per campagne Long. */
export async function getMonstersForInitiative(
  campaignId: string
): Promise<
  | {
      success: true;
      data: {
        id: string;
        name: string;
        hp: number;
        armorClass?: number;
        imageUrl?: string | null;
        contentBody?: string;
        is_core?: boolean;
        global_status?: "alive" | "dead";
      }[];
    }
  | { success: false; error: string }
> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) return { success: false, error: "Non autenticato." };
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    const isGmOrAdmin = profile?.role === "gm" || profile?.role === "admin";
    if (!isGmOrAdmin) return { success: false, error: "Solo il Master può usare questa funzione." };
    const isAdmin = profile?.role === "admin";

    let monsterQuery = supabase
      .from("wiki_entities")
      .select("id, name, attributes, is_core, global_status, image_url, content")
      .eq("campaign_id", campaignId)
      .eq("is_campaign_document", false)
      .eq("type", "monster")
      .order("name");
    if (!isAdmin) monsterQuery = monsterQuery.eq("admin_only", false);
    const { data: rows, error } = await monsterQuery;

    if (error) {
      console.error("[getMonstersForInitiative]", error);
      return { success: false, error: error.message ?? "Errore nel caricamento." };
    }

    const list = (rows ?? []).map((r: { id: string; name: string; attributes: unknown; is_core?: boolean; global_status?: string; image_url?: string | null; content?: unknown }) => {
      const attrs = (r.attributes as { statblock?: string; combat_stats?: { hp?: string; ac?: string } } | null) ?? {};
      const hpStr = attrs.combat_stats?.hp;
      const acStr = attrs.combat_stats?.ac;
      const hp = hpStr != null && hpStr !== "" ? parseInt(String(hpStr), 10) : 0;
      const ac = acStr != null && acStr !== "" ? parseInt(String(acStr), 10) : 0;
      const statblock = typeof attrs.statblock === "string" ? attrs.statblock.trim() : "";
      const contentBody = statblock || getWikiContentBody(r.content);
      return {
        id: r.id,
        name: r.name,
        hp: Number.isNaN(hp) ? 0 : hp,
        armorClass: Number.isNaN(ac) ? 0 : ac,
        imageUrl: r.image_url ?? null,
        contentBody,
        ...(r.is_core != null && { is_core: r.is_core }),
        ...(r.global_status === "alive" || r.global_status === "dead" ? { global_status: r.global_status as "alive" | "dead" } : {}),
      };
    });
    return { success: true, data: list };
  } catch (err) {
    console.error("[getMonstersForInitiative]", err);
    return { success: false, error: "Errore imprevisto." };
  }
}

/** Restituisce PE (xp_value) per una lista di mostri (wiki_entities) dato l'elenco di id. Solo GM/Admin. */
export async function getMonstersXpForIds(
  campaignId: string,
  entityIds: string[]
): Promise<
  | { success: true; data: { id: string; xp_value: number }[] }
  | { success: false; error: string }
> {
  if (!entityIds.length) {
    return { success: true, data: [] };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) return { success: false, error: "Non autenticato." };

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    const isGmOrAdmin = profile?.role === "gm" || profile?.role === "admin";
    if (!isGmOrAdmin) return { success: false, error: "Solo il Master può usare questa funzione." };
    const isAdmin = profile?.role === "admin";

    let monsterXpQuery = supabase
      .from("wiki_entities")
      .select("id, xp_value")
      .eq("campaign_id", campaignId)
      .eq("is_campaign_document", false)
      .eq("type", "monster")
      .in("id", entityIds);
    if (!isAdmin) monsterXpQuery = monsterXpQuery.eq("admin_only", false);
    const { data: rows, error } = await monsterXpQuery;

    if (error) {
      console.error("[getMonstersXpForIds]", error);
      return { success: false, error: error.message ?? "Errore nel caricamento." };
    }

    const list =
      (rows ?? []).map((r: { id: string; xp_value?: number | null }) => ({
        id: r.id,
        xp_value: typeof r.xp_value === "number" && Number.isFinite(r.xp_value) ? Math.max(0, Math.floor(r.xp_value)) : 0,
      })) ?? [];

    return { success: true, data: list };
  } catch (err) {
    console.error("[getMonstersXpForIds]", err);
    return { success: false, error: "Errore imprevisto." };
  }
}

export type GmGalleryItem = {
  id: string;
  title: string;
  entity_id?: string;
  category: "pg" | "npc" | "monster" | "location" | "item" | "lore";
  image_url: string | null;
  media_type?: "image" | "video";
  video_url?: string;
  telegram_fallback_id?: string | null;
  linked_mission_id?: string | null;
  mission_title?: string | null;
  linked_search_terms?: string[];
};

export type GmGalleryWikiMissionFilter = "all" | "none" | string;

/** Elenco missioni (Long) per select GM / filtri wiki. Solo GM/Admin. */
export async function listCampaignMissionsLiteForGm(
  campaignId: string
): Promise<
  | { success: true; data: { id: string; title: string; mission_kind: "organization" | "personal" }[] }
  | { success: false; message: string }
> {
  if (!campaignId?.trim()) return { success: false, message: "Campagna non valida." };
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) return { success: false, message: "Non autenticato." };
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "gm" && profile?.role !== "admin") {
      return { success: false, message: "Non autorizzato." };
    }
    const { data, error } = await supabase
      .from("campaign_missions")
      .select("id, title, mission_kind")
      .eq("campaign_id", campaignId)
      .order("title", { ascending: true });
    if (error) return { success: false, message: error.message ?? "Errore nel caricamento missioni." };
    return {
      success: true,
      data: (data ?? []).map((r: { id: string; title: string; mission_kind?: string | null }) => ({
        id: r.id,
        title: r.title?.trim() ? r.title : "Senza titolo",
        mission_kind: (r.mission_kind === "personal" ? "personal" : "organization") as "organization" | "personal",
      })),
    };
  } catch {
    return { success: false, message: "Errore imprevisto." };
  }
}

/** Galleria multimediale GM Screen: immagini da Wiki (tutte le categorie) + personaggi della campagna. Solo GM/Admin. */
export async function getGmGalleryItems(
  campaignId: string,
  opts?: { wikiMissionFilter?: GmGalleryWikiMissionFilter }
): Promise<
  | { success: true; data: GmGalleryItem[] }
  | { success: false; error: string }
> {
  const wikiMissionFilter = opts?.wikiMissionFilter ?? "all";
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: "Non autenticato." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    const isGmOrAdmin = profile?.role === "gm" || profile?.role === "admin";
    if (!isGmOrAdmin) {
      return { success: false, error: "Solo il Master può usare la galleria." };
    }
    const isAdmin = profile?.role === "admin";

    const { data: missionsRows } = await supabase
      .from("campaign_missions")
      .select("id, title")
      .eq("campaign_id", campaignId);
    const missionTitleById = new Map(
      (missionsRows ?? []).map((m: { id: string; title: string }) => [
        m.id,
        m.title?.trim() ? m.title : "Senza titolo",
      ])
    );

    let wikiSelect = "id, name, type, image_url, attributes, telegram_fallback_id, linked_mission_id, admin_only";
    let wikiQuery = supabase
      .from("wiki_entities")
      .select(wikiSelect)
      .eq("campaign_id", campaignId);
    if (!isAdmin) wikiQuery = wikiQuery.eq("admin_only", false);
    let { data: wikiRows, error: wikiErr } = await wikiQuery;

    if (wikiErr && isMissingWikiLinkedMissionColumnError(wikiErr)) {
      wikiSelect = "id, name, type, image_url, attributes, telegram_fallback_id, admin_only";
      let retryQuery = supabase
        .from("wiki_entities")
        .select(wikiSelect)
        .eq("campaign_id", campaignId);
      if (!isAdmin) retryQuery = retryQuery.eq("admin_only", false);
      const retry = await retryQuery;
      wikiRows = retry.data;
      wikiErr = retry.error;
    }

    if (wikiErr) {
      console.error("[getGmGalleryItems] wiki", wikiErr);
      return {
        success: false,
        error: wikiErr.message ?? "Errore nel caricamento dal wiki.",
      };
    }

    type WikiRow = {
      attributes?: Record<string, unknown> | null;
      id: string;
      name: string;
      type: string;
      image_url: string | null;
      telegram_fallback_id?: string | null;
      linked_mission_id?: string | null;
    };

    const visibleWiki = (wikiRows ?? []) as unknown as WikiRow[];
    const wikiNames = new Map(visibleWiki.map((row) => [row.id, row.name]));
    let mapsQuery = supabase.from("maps").select("id, name").eq("campaign_id", campaignId);
    if (!isAdmin) mapsQuery = mapsQuery.eq("admin_only", false);

    const [relationships, maps] = await Promise.all([
      supabase
        .from("wiki_relationships")
        .select("source_id, target_id, target_map_id, label")
        .eq("campaign_id", campaignId),
      mapsQuery,
    ]);
    if (relationships.error) console.error("[getGmGalleryItems] relationships", relationships.error);
    if (maps.error) console.error("[getGmGalleryItems] maps", maps.error);

    const mapNames = new Map((maps.data ?? []).map((map) => [map.id, map.name]));
    const linkedSearchTerms = new Map<string, string[]>();

    function addLinkTerms(entityId: string, linkedName: string, label: string | null) {
      const terms = linkedSearchTerms.get(entityId) ?? [];
      terms.push(linkedName);
      if (label?.trim() && label.trim() !== "—") terms.push(label);
      linkedSearchTerms.set(entityId, terms);
    }

    for (const link of relationships.data ?? []) {
      const sourceName = wikiNames.get(link.source_id);
      if (!sourceName) continue;

      if (link.target_map_id) {
        const mapName = mapNames.get(link.target_map_id);
        if (mapName) addLinkTerms(link.source_id, mapName, link.label);
      } else if (link.target_id) {
        const targetName = wikiNames.get(link.target_id);
        if (!targetName) continue;

        addLinkTerms(link.source_id, targetName, link.label);
        addLinkTerms(link.target_id, sourceName, link.label);
      }
    }

    let filteredWiki = visibleWiki;
    if (wikiMissionFilter === "none") {
      filteredWiki = filteredWiki.filter((r) => !r.linked_mission_id);
    } else if (wikiMissionFilter !== "all") {
      filteredWiki = filteredWiki.filter((r) => r.linked_mission_id === wikiMissionFilter);
    }

    const wikiItems: GmGalleryItem[] = filteredWiki.flatMap((r) => {
      const t = r.type as "npc" | "monster" | "location" | "item" | "lore";
      const safeType: GmGalleryItem["category"] =
        t === "npc" || t === "monster" || t === "location" || t === "item" || t === "lore" ? t : "lore";
      const mid = r.linked_mission_id ?? null;
      const base = {
        entity_id: r.id,
        linked_search_terms: linkedSearchTerms.get(r.id),
        category: safeType,
        linked_mission_id: mid,
        mission_title: mid ? missionTitleById.get(mid) ?? null : null,
      };
      return [
        ...(r.image_url || r.telegram_fallback_id ? [{ ...base,
        id: r.id,
        title: r.name,
        category: safeType,
        image_url: r.image_url ?? null,
        telegram_fallback_id: r.telegram_fallback_id ?? null,
        linked_mission_id: mid,
        mission_title: mid ? missionTitleById.get(mid) ?? null : null,
      }] : []),
      ...getWikiImages(r.attributes).map(image => ({ ...base, id: `${r.id}:${image.id}`, title: image.title ? `${r.name} · ${image.title}` : r.name, image_url: image.url, telegram_fallback_id: image.telegram_fallback_id ?? null })),
      ...getWikiVideos(r.attributes).map(video => ({ ...base, id: `video:${r.id}:${video.id}`, title: `${r.name} · ${video.title}`, image_url: null, media_type: "video" as const, video_url: video.url })),
      ];
    });

    // Personaggi della campagna con immagine
    const { data: charRows, error: charErr } = await supabase
      .from("campaign_characters")
      .select("id, name, image_url")
      .eq("campaign_id", campaignId)
      .not("image_url", "is", null);

    if (charErr) {
      console.error("[getGmGalleryItems] characters", charErr);
      return {
        success: false,
        error: charErr.message ?? "Errore nel caricamento dei personaggi.",
      };
    }

    const charItems: GmGalleryItem[] = (charRows ?? []).map(
      (r: { id: string; name: string; image_url: string | null }) => ({
        id: `pg-${r.id}`,
        title: r.name,
        category: "pg",
        image_url: r.image_url ?? null,
        telegram_fallback_id: null,
      })
    );

    const items = [...wikiItems, ...charItems];
    return { success: true, data: items };
  } catch (err) {
    console.error("[getGmGalleryItems]", err);
    return { success: false, error: "Errore imprevisto." };
  }
}

// --- Bulk Import Wiki ---

/** Campi opzionali per mostri/NPC: hp (Punti vita), ac (Classe Armatura), gs (Grado di Sfida), exp (Punti Esperienza). */
export type BulkImportWikiItem = {
  title: string;
  entity_id?: string;
  category: WikiEntityType;
  description?: string;
  content: string;
  image_url?: string;
  is_secret?: boolean;
  /** Punti vita (mostro/NPC) */
  hp?: number | string;
  /** Classe Armatura (mostro/NPC) */
  ac?: number | string;
  /** Grado di Sfida (mostro/NPC) */
  gs?: number | string;
  /** Punti Esperienza (solo mostro, colonna xp_value) */
  exp?: number | string;
};

export type BulkImportWikiResult = {
  success: boolean;
  message: string;
  imported?: number;
  failed?: number;
};

/**
 * Importazione massiva di voci wiki. Solo GM/Admin.
 * Inserisce in batch; in caso di errore (es. vincoli) restituisce messaggio e conteggi.
 */
export async function bulkImportWiki(
  campaignId: string,
  items: BulkImportWikiItem[]
): Promise<BulkImportWikiResult> {
  if (!campaignId?.trim()) {
    return { success: false, message: "Campagna non valida." };
  }
  if (!Array.isArray(items) || items.length === 0) {
    return { success: false, message: "Nessuna voce da importare." };
  }

  const validTypes = new Set(WIKI_ENTITY_TYPES);
  const rows: Record<string, unknown>[] = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const title = typeof it?.title === "string" ? it.title.trim() : "";
    const category = typeof it?.category === "string" ? it.category.trim().toLowerCase() : "";
    const content = typeof it?.content === "string" ? it.content : String(it?.content ?? "");
    const description = typeof it?.description === "string" ? it.description.trim() : "";
    const isSecret = Boolean(it?.is_secret);

    if (!title) {
      return { success: false, message: `Voce ${i + 1}: il titolo è obbligatorio.` };
    }
    if (!validTypes.has(category as WikiEntityType)) {
      return {
        success: false,
        message: `Voce "${title}": categoria non valida. Usa: npc, monster, location, item, lore.`,
      };
    }

    const toStr = (v: number | string | undefined): string =>
      v === undefined || v === null ? "" : String(v).trim();
    const toNum = (v: number | string | undefined): number | null => {
      if (v === undefined || v === null) return null;
      const n = typeof v === "number" ? v : parseInt(String(v).trim(), 10);
      return Number.isFinite(n) ? Math.max(0, n) : null;
    };

    const attributes: Record<string, unknown> = {};
    const isMonsterOrNpc = category === "monster" || category === "npc";
    if (isMonsterOrNpc) {
      const hp = toStr(it?.hp);
      const ac = toStr(it?.ac);
      const gs = toStr(it?.gs);
      if (hp !== "" || ac !== "" || gs !== "") {
        attributes.combat_stats = {
          hp: hp || undefined,
          ac: ac || undefined,
          cr: gs || undefined,
        };
      }
    }

    let imageUrl: string | null = null;
    if (typeof it?.image_url === "string" && it.image_url.trim()) {
      const normalized = normalizeImageUrl(it.image_url.trim());
      if (normalized.startsWith("/api/tg-image/") || normalized.startsWith("/api/tg-file/")) {
        imageUrl = normalized;
      } else {
        imageUrl = parseSafeExternalUrl(normalized);
        if (!imageUrl) {
          return { success: false, message: `Voce "${title}": URL immagine non valido o non consentito.` };
        }
      }
    }

    const row: Record<string, unknown> = {
      campaign_id: campaignId,
      name: title,
      type: category,
      content: { ...(description ? { description } : {}), body: content },
      is_secret: isSecret,
      visibility: isSecret ? "secret" : "public",
      image_url: imageUrl,
      attributes: Object.keys(attributes).length > 0 ? attributes : {},
      tags: [],
    };

    if (category === "monster") {
      const exp = toNum(it?.exp);
      if (exp !== null) row.xp_value = exp;
    }

    rows.push(row);
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { success: false, message: "Devi essere autenticato." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    if (profile?.role !== "gm" && profile?.role !== "admin") {
      return { success: false, message: "Solo GM e Admin possono importare voci wiki." };
    }

    const { data, error } = await supabase
      .from("wiki_entities")
      .insert(rows)
      .select("id");

    if (error) {
      console.error("[bulkImportWiki]", error);
      const msg = error.message ?? "Errore durante l'importazione.";
      const isUnique = msg.toLowerCase().includes("unique") || msg.toLowerCase().includes("duplicate");
      return {
        success: false,
        message: isUnique
          ? "Uno o più titoli sono già presenti nella campagna. Verifica che non ci siano duplicati."
          : msg,
      };
    }

    const imported = Array.isArray(data) ? data.length : 0;
    revalidatePath(`/campaigns/${campaignId}`);
    return {
      success: true,
      message: imported === 1 ? "1 voce importata." : `${imported} voci importate.`,
      imported,
    };
  } catch (err) {
    console.error("[bulkImportWiki]", err);
    return {
      success: false,
      message: "Si è verificato un errore imprevisto. Riprova.",
    };
  }
}

/** Generazione rapida wiki con iniezione ai_context (Agente Generatore). */
export async function generateWikiQuickAiAction(
  campaignId: string,
  userPrompt: string,
  entityType: WikiGeneratorEntityType
): Promise<
  { success: true; data: WikiAiTextGeneration } | { success: false; message: string }
> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return { success: false, message: "Devi essere autenticato." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    if (profile?.role !== "gm" && profile?.role !== "admin") {
      return { success: false, message: "Solo GM e Admin possono usare la generazione AI." };
    }

    const result = await generateContextualText(campaignId, userPrompt, entityType);
    if (!result.ok) {
      return { success: false, message: result.error };
    }

    return { success: true, data: result.data };
  } catch (err) {
    console.error("[generateWikiQuickAiAction]", err);
    return { success: false, message: "Si è verificato un errore imprevisto. Riprova." };
  }
}

/** Promote an existing gallery image without changing other wiki fields. */
export async function setWikiPrimaryImage(entityId: string, campaignId: string, imageId: string): Promise<UpdateEntityResult> {
  try {
    const entity = await getEntity(entityId, campaignId);
    if (!entity) return { success: false, message: "Voce wiki non accessibile." };
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, message: "Non autenticato." };
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "gm" && profile?.role !== "admin") return { success: false, message: "Solo GM e Admin possono scegliere l’immagine principale." };
    const payload = promoteWikiImage(entity, imageId);
    // Avoid overwriting a gallery edited while this request was in flight.
    const { data, error } = await supabase.from("wiki_entities").update(payload).eq("id", entityId).eq("campaign_id", campaignId).eq("updated_at", entity.updated_at).select("id").maybeSingle();
    if (error) return { success: false, message: "Impossibile salvare l’immagine principale." };
    if (!data) return { success: false, message: "La voce è stata modificata. Aggiorna la pagina e riprova." };
    revalidatePath(`/campaigns/${campaignId}`);
    revalidatePath(`/campaigns/${campaignId}/wiki/${entityId}`);
    return { success: true, message: "Immagine principale aggiornata." };
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : "Errore imprevisto." };
  }
}
