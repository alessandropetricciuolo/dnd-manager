"use server";

import { createSupabaseServerClient } from "@/utils/supabase/server";
import { getWikiContentBody, getWikiContentDescription } from "@/lib/wiki/content";
import type { GmGalleryItem } from "./wiki-actions";
import { allRows } from "@/lib/wiki/all-rows";
import { loadGeography } from "@/lib/wiki/load-geography";
import type { GeographySelection, WikiGeographyData } from "@/lib/wiki/geography";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


async function authorize(campaignId: string) {
  if (!UUID.test(campaignId)) throw new Error("Campagna non valida.");
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error("Non autenticato.");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "gm" && profile?.role !== "admin") throw new Error("Questa pagina è riservata a GM e Admin.");
  const { data: campaign } = await supabase.from("campaigns").select("id, name").eq("id", campaignId).single();
  if (!campaign) throw new Error("Campagna non accessibile.");
  return { supabase, isAdmin: profile.role === "admin", campaign, viewerId: user.id };
}

export async function getWikiGeographyData(campaignId: string): Promise<{ success: true; data: WikiGeographyData } | { success: false; error: string }> {
  try {
    const access = await authorize(campaignId);
    const { geo } = await loadGeography(campaignId, access, false);
    return { success: true, data: geo };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Impossibile caricare la Wiki geografica." };
  }
}

type RegiaDetail = { body: string; description: string; missionId: string | null; tags: string[] };
type RegiaData = {
  geo: WikiGeographyData;
  media: GmGalleryItem[];
  details: Record<string, RegiaDetail>;
  missions: { id: string; title: string }[];
  viewerId: string;
};

export async function getRegiaData(campaignId: string): Promise<{ success: true; data: RegiaData } | { success: false; error: string }> {
  try {
    const access = await authorize(campaignId);
    const [{ getWikiImages }, { getWikiVideos }] = await Promise.all([
      import("@/lib/wiki/images"), import("@/lib/wiki/videos"),
    ]);
    const { supabase, viewerId } = access;
    const [{ geo, entities, maps }, missions, characters] = await Promise.all([
      loadGeography(campaignId, access, true),
      allRows((from, to) => supabase.from("campaign_missions").select("id, title")
        .eq("campaign_id", campaignId).order("id").range(from, to)),
      allRows((from, to) => supabase.from("campaign_characters").select("id, name, image_url")
        .eq("campaign_id", campaignId).not("image_url", "is", null).order("id").range(from, to)),
    ]);
    const missionList = missions.map(m => ({ id: m.id, title: m.title?.trim() ? m.title : "Senza titolo" }));
    const missionTitles = new Map(missionList.map(m => [m.id, m.title]));
    const details: Record<string, RegiaDetail> = {};
    const media: GmGalleryItem[] = [];
    for (const entity of entities) {
      const attributes = entity.attributes as Record<string, unknown> | null;
      const missionId = entity.linked_mission_id && missionTitles.has(entity.linked_mission_id) ? entity.linked_mission_id : null;
      details[entity.id] = {
        body: getWikiContentBody(entity.content),
        description: getWikiContentDescription(entity.content),
        missionId,
        tags: Array.isArray(entity.tags) ? entity.tags.filter((tag: unknown): tag is string => typeof tag === "string") : [],
      };
      const category: GmGalleryItem["category"] = ["npc", "monster", "location", "item", "lore"].includes(entity.type)
        ? entity.type as GmGalleryItem["category"] : "lore";
      const base = { entity_id: entity.id, category, linked_mission_id: missionId, mission_title: missionId ? missionTitles.get(missionId) ?? null : null };
      if (entity.image_url || entity.telegram_fallback_id) media.push({
        ...base, id: entity.id, title: entity.name, image_url: entity.image_url,
        telegram_fallback_id: entity.telegram_fallback_id,
      });
      for (const image of getWikiImages(attributes)) media.push({
        ...base, id: `${entity.id}:${image.id}`, title: image.title ? `${entity.name} · ${image.title}` : entity.name,
        image_url: image.url, telegram_fallback_id: image.telegram_fallback_id ?? null,
      });
      for (const video of getWikiVideos(attributes)) media.push({
        ...base, id: `video:${entity.id}:${video.id}`, title: `${entity.name} · ${video.title}`,
        image_url: null, media_type: "video", video_url: video.url,
      });
    }
    for (const map of maps) details[`map-${map.id}`] = {
      body: map.description ?? "", description: "", missionId: null, tags: [],
    };
    for (const character of characters) media.push({
      id: `pg-${character.id}`, title: character.name, category: "pg",
      image_url: character.image_url, telegram_fallback_id: null,
    });
    return { success: true, data: { geo, media, details, missions: missionList, viewerId } };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Impossibile caricare la Regia." };
  }
}

export type WikiGeographyDetail = {
  body: string;
  description: string;
  attributes: Record<string, unknown>;
  imageUrl: string | null;
  telegramFallbackId: string | null;
};

/** Rechecks role, campaign and protected endpoints for every on-demand read. */
export async function getWikiGeographyDetail(campaignId: string, selection: GeographySelection): Promise<{ success: true; data: WikiGeographyDetail } | { success: false; error: string }> {
  try {
    if (!selection || !UUID.test(selection.id) || !["wiki", "map"].includes(selection.kind)) throw new Error("Voce non valida.");
    const { supabase, isAdmin } = await authorize(campaignId);
    if (selection.kind === "map") {
      let query = supabase.from("maps").select("description, image_url").eq("campaign_id", campaignId).eq("id", selection.id);
      if (!isAdmin) query = query.eq("admin_only", false);
      const { data, error } = await query.single();
      if (error || !data) throw new Error("Mappa non disponibile.");
      return { success: true, data: { body: data.description ?? "", description: "", attributes: {}, imageUrl: data.image_url, telegramFallbackId: null } };
    }
    let query = supabase.from("wiki_entities").select("content, attributes, image_url, telegram_fallback_id")
      .eq("campaign_id", campaignId).eq("id", selection.id).eq("is_campaign_document", false).is("archived_at", null);
    if (!isAdmin) query = query.eq("admin_only", false);
    const { data, error } = await query.single();
    if (error || !data) throw new Error("Voce non disponibile. Potrebbe essere stata modificata o archiviata: aggiorna la vista.");
    return { success: true, data: { body: getWikiContentBody(data.content), description: getWikiContentDescription(data.content), attributes: (data.attributes ?? {}) as Record<string, unknown>, imageUrl: data.image_url, telegramFallbackId: data.telegram_fallback_id } };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Impossibile aprire la voce." };
  }
}
