import type { SupabaseClient } from "@supabase/supabase-js";
import type { RelationKind } from "./relation-kind";
import type { WikiGeographyData } from "./geography";
import { allRows } from "./all-rows";

type EntityRow = {
  id: string; name: string; type: string; image_url: string | null;
  telegram_fallback_id: string | null; admin_only: boolean; mcp_status: string | null;
  content?: unknown; attributes?: unknown; linked_mission_id?: string | null; tags?: unknown;
};
type MapRow = {
  id: string; name: string; map_type: string; parent_map_id: string | null;
  wiki_entity_id: string | null; image_url: string | null; admin_only: boolean; description?: string | null;
};

export async function loadGeography(campaignId: string, access: {supabase: SupabaseClient; isAdmin: boolean; campaign: {name: string}}, extended: boolean) {
  const { supabase, isAdmin, campaign } = access;
  const [entityRows, mapRows, relationships] = await Promise.all([
    allRows((from, to) => {
      let query = supabase.from("wiki_entities").select((extended
        ? "id, name, type, image_url, telegram_fallback_id, admin_only, mcp_status, content, attributes, linked_mission_id, tags"
        : "id, name, type, image_url, telegram_fallback_id, admin_only, mcp_status") as string)
        .eq("campaign_id", campaignId).eq("is_campaign_document", false).is("archived_at", null).order("id").range(from, to);
      if (!isAdmin) query = query.eq("admin_only", false);
      return query;
    }),
    allRows((from, to) => {
      let query = supabase.from("maps").select((extended
        ? "id, name, map_type, parent_map_id, wiki_entity_id, image_url, admin_only, description"
        : "id, name, map_type, parent_map_id, wiki_entity_id, image_url, admin_only") as string)
        .eq("campaign_id", campaignId).order("id").range(from, to);
      if (!isAdmin) query = query.eq("admin_only", false);
      return query;
    }),
    allRows((from, to) => supabase.from("wiki_relationships").select("id, source_id, target_id, target_map_id, label, relation_kind")
      .eq("campaign_id", campaignId).order("id").range(from, to)),
  ]);
  const entities = entityRows as unknown as EntityRow[];
  const maps = mapRows as unknown as MapRow[];
  const entityIds = new Set(entities.map(entity => entity.id));
  const mapIds = new Set(maps.map(map => map.id));
  const geo: WikiGeographyData = {
    campaignName: campaign.name,
    entities: entities.map(entity => ({ id: entity.id, name: entity.name, type: entity.type, imageUrl: entity.image_url, telegramFallbackId: entity.telegram_fallback_id, adminOnly: Boolean(entity.admin_only), status: entity.mcp_status ?? undefined })),
    maps: maps.map(map => ({ id: map.id, name: map.name, mapType: map.map_type, parentId: map.parent_map_id && mapIds.has(map.parent_map_id) ? map.parent_map_id : null, wikiEntityId: map.wiki_entity_id && entityIds.has(map.wiki_entity_id) ? map.wiki_entity_id : null, imageUrl: map.image_url, adminOnly: Boolean(map.admin_only) })),
    relationships: relationships.filter(relationship => entityIds.has(relationship.source_id) && (relationship.target_id ? entityIds.has(relationship.target_id) : relationship.target_map_id ? mapIds.has(relationship.target_map_id) : false))
      .map(relationship => ({ id: relationship.id, sourceId: relationship.source_id, targetId: relationship.target_id, targetMapId: relationship.target_map_id, label: relationship.label ?? "", kind: (relationship.relation_kind ?? null) as RelationKind | null })),
  };
  return { geo, entities, maps };
}
