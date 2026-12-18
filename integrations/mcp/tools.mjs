import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const campaign_id = z.string().uuid();
const entity_id = z.string().uuid();
const revision = z.number().int().positive();
const admin_only = z.boolean().optional();
const create = { campaign_id, name: z.string().trim().min(1).max(200), body: z.string().max(100000), attributes: z.record(z.unknown()).optional(), admin_only };
const createMonster = { ...create, xp_value: z.number().int().min(0).optional(), is_core: z.boolean().optional() };

export const definitions = {
  list_extras: { description: "List campaign extras, including promoted identities, without GM notes or session history.", schema: { campaign_id, city_id: entity_id.optional(), limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).max(10000).optional() }, read: true },
  create_extra: { description: "Create one unique campaign extra with a portrait, city map ID and optional Wiki location ID. PNG, JPEG or WebP up to 3 MiB. No Wiki entry.", schema: { campaign_id, city_id: entity_id, venue_id: entity_id.optional(), name: z.string().trim().min(1).max(120), filename: z.string().min(1).max(120), mime_type: z.enum(["image/png","image/jpeg","image/webp"]), data_base64: z.string().min(1).max(4194304) }, read: false },
  search_lore: { description: "Search the scoped campaign Wiki. Admin-only rows require the verified personal Admin scope.", schema: { campaign_id, query: z.string().min(1).max(200), limit: z.number().int().min(1).max(50).optional(), offset: z.number().int().min(0).max(10000).optional(), admin_only }, read: true },
  read_entity_images: { description: "See actual primary, gallery and attached Wiki images before generating coherent artwork. Pass returned images as visual references to the generator. Paginate up to 3 images; PDFs excluded. Admin-only content requires explicit opt-in.", schema: { campaign_id, entity_id, admin_only, offset: z.number().int().min(0).max(10000).optional(), limit: z.number().int().min(1).max(3).optional() }, read: true },
  read_map_image: { description: "See the actual scoped Atlas map as a visual reference for coherent artwork.", schema: { campaign_id, map_id: entity_id, admin_only }, read: true },
  get_entity: { description: "Read a scoped Wiki entity and its revision. Admin-only rows require the verified personal Admin scope.", schema: { campaign_id, entity_id, admin_only }, read: true },
  list_wiki_relationships: { description: "List real Wiki-to-Wiki and Wiki-to-map relationship rows with endpoint metadata. Admin-only endpoints require explicit opt-in.", schema: { campaign_id, limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).max(10000).optional(), admin_only }, read: true },
  upsert_wiki_relationship: { description: "Idempotently create one real Wiki-to-Wiki or Wiki-to-map relationship and return its database readback. Call twice for a bidirectional Wiki pair.", schema: { campaign_id, source_id: entity_id, target_id: entity_id.optional(), target_map_id: entity_id.optional(), label: z.string().trim().min(1).max(200), admin_only } },
  search_maps: { description: "List or search scoped Atlas maps before creation to resolve parent IDs and prevent duplicates.", schema: { campaign_id, query: z.string().trim().min(1).max(200).optional(), map_type: z.enum(["world", "continent", "city", "dungeon", "district", "building"]).optional(), limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).max(10000).optional(), admin_only }, read: true },
  get_map: { description: "Read a scoped Atlas map by ID after search or creation.", schema: { campaign_id, map_id: entity_id, admin_only }, read: true },
  create_lore: { destructive: false, description: "Create scoped private draft lore; set admin_only only for protected Admin content.", schema: create },
  create_npc: { destructive: false, description: "Create a scoped private draft NPC.", schema: create },
  create_location: { destructive: false, description: "Create a scoped private draft location.", schema: create },
  create_item: { destructive: false, description: "Create a scoped private draft item.", schema: create },
  create_monster: { destructive: false, description: "Create a scoped private draft monster, including combat attributes and XP.", schema: createMonster },
  update_entity: { description: "Patch a scoped entity using its current revision. Revision conflicts must be reread.", schema: { campaign_id, entity_id, revision, name: create.name.optional(), body: create.body.optional(), attributes: create.attributes, admin_only } },
  upload_asset: { description: "Store a scoped private PNG/JPEG/WebP/PDF supplied as base64; no remote URL fetching.", schema: { campaign_id, filename: z.string().min(1).max(120), mime_type: z.enum(["image/png", "image/jpeg", "image/webp", "application/pdf"]), data_base64: z.string().max(699052) } },
  attach_asset: { description: "Attach a scoped uploaded asset to a Wiki entity.", schema: { campaign_id, entity_id, asset_id: z.string().uuid() } },
  upload_entity_image: { description: "Upload a Wiki image using its current revision. Use mode gallery to ADD a visible image preserving the cover and existing gallery. Mode primary (default for compatibility) REPLACES the cover. For multiple images use each returned revision. Supports PNG/JPEG/WebP up to 3 MiB.", schema: { campaign_id, entity_id, revision, filename: z.string().min(1).max(120), mime_type: z.enum(["image/png", "image/jpeg", "image/webp"]), data_base64: z.string().max(4194304), mode: z.enum(["primary", "gallery"]).optional(), title: z.string().max(200).optional() } },
  upload_map_image: { description: "Replace an existing Atlas map image; requires expected_updated_at from get_map, preserves identity, hierarchy and visibility. Verify site display separately.", schema: { campaign_id, map_id: entity_id, expected_updated_at: z.string().datetime({ offset: true }), admin_only, filename: z.string().min(1).max(120), mime_type: z.enum(["image/png", "image/jpeg", "image/webp"]), data_base64: z.string().max(4194304) } },
  upload_map: { description: "Create a scoped Atlas map from an HTTPS image URL or upload a PNG/JPEG/WebP up to 3 MiB. Defaults to secret.", schema: { campaign_id, name: z.string().trim().min(1).max(200), description: z.string().max(10000).optional(), map_type: z.enum(["world", "continent", "city", "dungeon", "district", "building"]).optional(), visibility: z.enum(["secret", "public"]).optional(), parent_map_id: entity_id.optional(), admin_only, image_url: z.string().url().optional(), filename: z.string().min(1).max(120).optional(), mime_type: z.enum(["image/png", "image/jpeg", "image/webp"]).optional(), data_base64: z.string().max(4194304).optional() } },
  set_status: { description: "Set editorial status on a scoped entity with its current revision.", schema: { campaign_id, entity_id, revision, status: z.enum(["draft", "proposed", "canonical", "deprecated"]) } },
  search_missions: { description: "List or search the real campaign mission board.", schema: { campaign_id, query: z.string().max(200).optional(), status: z.enum(["open", "in_progress", "completed"]).optional(), limit: z.number().int().min(1).max(50).optional(), offset: z.number().int().min(0).max(10000).optional() }, read: true },
  get_mission: { description: "Read one mission and its updated_at concurrency token.", schema: { campaign_id, mission_id: entity_id }, read: true },
  create_mission: { description: "Create a real open mission after duplicate validation.", schema: { campaign_id, grade: z.string().trim().min(1).max(20), title: z.string().trim().min(1).max(200), committente: z.string().trim().min(1).max(500), ubicazione: z.string().trim().min(1).max(500), paga: z.string().trim().min(1).max(500), urgenza: z.string().trim().min(1).max(500), description: z.string().trim().min(1).max(100000), points_reward: z.number().int().min(0).optional() } },
  update_mission: { description: "Patch a mission using expected_updated_at.", schema: { campaign_id, mission_id: entity_id, expected_updated_at: z.string().min(1), grade: z.string().trim().min(1).max(20).optional(), title: z.string().trim().min(1).max(200).optional(), committente: z.string().trim().min(1).max(500).optional(), ubicazione: z.string().trim().min(1).max(500).optional(), paga: z.string().trim().min(1).max(500).optional(), urgenza: z.string().trim().min(1).max(500).optional(), description: z.string().trim().min(1).max(100000).optional(), points_reward: z.number().int().min(0).optional() } },
  set_mission_status: { description: "Set an unfinished mission to open or in progress.", schema: { campaign_id, mission_id: entity_id, expected_updated_at: z.string().min(1), status: z.enum(["open", "in_progress"]) } },
  complete_mission: { description: "Complete a mission and assign guild and treasure.", schema: { campaign_id, mission_id: entity_id, expected_updated_at: z.string().min(1), guild_id: entity_id.optional(), treasure_gp: z.number().int().min(0).optional(), treasure_sp: z.number().int().min(0).optional(), treasure_cp: z.number().int().min(0).optional() } },
  reopen_mission: { description: "Reopen a completed mission.", schema: { campaign_id, mission_id: entity_id, expected_updated_at: z.string().min(1) } },
  delete_mission: { description: "Permanently delete a mission using its concurrency token.", schema: { campaign_id, mission_id: entity_id, expected_updated_at: z.string().min(1) } },
  list_mission_encounters: { description: "List mission encounters.", schema: { campaign_id, mission_id: entity_id.optional() }, read: true },
  create_mission_encounter: { description: "Create a mission encounter.", schema: { campaign_id, mission_id: entity_id, name: z.string().trim().min(1).max(200), notes: z.string().max(10000).nullable().optional() } },
  update_mission_encounter: { description: "Update a mission encounter.", schema: { campaign_id, encounter_id: entity_id, name: z.string().trim().min(1).max(200), notes: z.string().max(10000).nullable().optional() } },
  delete_mission_encounter: { description: "Permanently delete a mission encounter.", schema: { campaign_id, encounter_id: entity_id } },
  replace_encounter_monsters: { description: "Replace an encounter monster lineup.", schema: { campaign_id, encounter_id: entity_id, monsters: z.array(z.object({ wiki_entity_id: entity_id, quantity: z.number().int().min(1) }).strict()).max(100) } },
  link_mission_resource: { description: "Link a Wiki entity, exploration map, or scene to a mission.", schema: { campaign_id, mission_id: entity_id, resource_type: z.enum(["wiki", "exploration_map", "scene"]), resource_id: entity_id } },
  list_sessions: { description: "List scheduled and completed sessions in the configured campaign, or read one session with its signups and stored close state.", schema: { campaign_id, session_id: entity_id.optional(), limit: z.number().int().min(1).max(50).optional(), offset: z.number().int().min(0).max(10000).optional() }, read: true },
  prepare_session_close: { description: "Save attendance and XP as a recoverable pre-close draft and return a reviewable proposal. Public summary and GM notes are caller supplied; no text is generated here.", schema: { campaign_id, session_id: entity_id, attendance: z.record(entity_id, z.enum(["attended", "absent"])), xp_gained: z.number().int().min(0), per_player_xp_awards: z.array(z.object({ playerId: entity_id, xp: z.number().int().min(0) }).strict()).max(100).optional(), elapsed_hours: z.number().int().min(0).max(10000), summary: z.string().trim().min(1).max(10000), gm_private_notes: z.string().max(20000).nullable().optional() } },
  close_session: { description: "Close a scheduled session using the token and timestamp returned for the exact reviewed proposal, then return the saved session, XP ledger, and character hours. Retry the identical confirmed proposal to retrieve the stored receipt.", schema: { campaign_id, session_id: entity_id, attendance: z.record(entity_id, z.enum(["attended", "absent"])), xp_gained: z.number().int().min(0), per_player_xp_awards: z.array(z.object({ playerId: entity_id, xp: z.number().int().min(0) }).strict()).max(100).optional(), elapsed_hours: z.number().int().min(0).max(10000), summary: z.string().trim().min(1).max(10000), gm_private_notes: z.string().max(20000).nullable().optional(), confirm_close: z.literal(true), proposal_token: z.string().regex(/^[a-f0-9]{64}$/), proposal_updated_at: z.string().datetime() } },
};

export function createServer(callBackend) {
  const server = new McpServer({ name: "barber-and-dragons", version: "0.1.0" });
  for (const [name, def] of Object.entries(definitions)) server.registerTool(name, {
    description: def.description,
    inputSchema: z.object(def.schema).strict(),
    annotations: { readOnlyHint: !!def.read, destructiveHint: def.destructive ?? !def.read, idempotentHint: !!def.read, openWorldHint: false },
  }, async (args) => {
    try {
      const data = await callBackend(name, args);
      if (name === "read_entity_images" || name === "read_map_image") {
        const { images, ...metadata } = data;
        return { content: [{ type: "text", text: JSON.stringify(metadata) }, ...images], structuredContent: metadata, ...(metadata.references.length && metadata.references.every(ref => ref.status === "unavailable") ? { isError: true } : {}) };
      }
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error.message || "Backend request failed" }] };
    }
  });
  return server;
}

/** The transport can only call the Next API; it never imports or connects to Supabase. */
export function backendClient(baseUrl, token, fetcher = fetch) {
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) throw new Error("Backend requires HTTPS or localhost");
  if (url.username || url.password) throw new Error("Credentials in URL forbidden");
  return async (operation, args) => {
    const response = await fetcher(new URL("/api/integrations/content", url), {
      method: "POST", redirect: "error", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ operation, args }), signal: AbortSignal.timeout(["read_entity_images", "read_map_image"].includes(operation) ? 45000 : 20000),
    });
    if (!response.ok) throw new Error(`B&D API ${response.status}: ${(await response.json().catch(() => ({}))).error ?? "Request failed"}`);
    return response.json();
  };
}
