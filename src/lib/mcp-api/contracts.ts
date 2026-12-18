export const entityKinds = ["campaign", "npc", "location", "faction", "quest", "item", "event", "session", "lore", "player_character", "monster"] as const;
export const statuses = ["draft", "proposed", "canonical", "deprecated"] as const;
export const operations = ["list_extras", "create_extra", "search_lore", "get_entity", "read_entity_images", "read_map_image", "list_wiki_relationships", "upsert_wiki_relationship", "search_maps", "get_map", "create_lore", "create_npc", "create_location", "create_item", "create_monster", "update_entity", "upload_asset", "attach_asset", "upload_entity_image", "upload_map", "upload_map_image", "set_status",
  "search_missions", "get_mission", "create_mission", "update_mission", "set_mission_status", "complete_mission", "reopen_mission", "delete_mission",
  "list_mission_encounters", "create_mission_encounter", "update_mission_encounter", "delete_mission_encounter", "replace_encounter_monsters", "link_mission_resource", "list_mission_resources",
  "list_sessions", "prepare_session_close", "close_session"] as const;
export type Operation = typeof operations[number];

export interface EntityEnvelope {
  schema_version: 1;
  id: string;
  campaign_id: string;
  kind: typeof entityKinds[number];
  name: string;
  body: string;
  attributes: Record<string, unknown>;
  admin_only: boolean;
  is_campaign_document?: boolean;
  status: typeof statuses[number];
  revision: number;
  image_url: string | null;
  xp_value?: number;
  is_core?: boolean;
  global_status?: string | null;
  source: { domain: "wiki"; id: string };
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields: Record<Operation, string[]> = {
  list_extras: ["city_id", "limit", "offset"],
  create_extra: ["name", "city_id", "venue_id", "filename", "mime_type", "data_base64"],
  search_lore: ["query", "limit", "offset", "admin_only", "collection"],
  get_entity: ["entity_id", "admin_only"],
  read_entity_images: ["entity_id", "admin_only", "offset", "limit"],
  read_map_image: ["map_id", "admin_only"],
  list_wiki_relationships: ["limit", "offset", "admin_only"],
  upsert_wiki_relationship: ["source_id", "target_id", "target_map_id", "label", "admin_only"],
  search_maps: ["query", "map_type", "limit", "offset", "admin_only"],
  get_map: ["map_id", "admin_only"],
  upload_map_image: ["map_id", "expected_updated_at", "admin_only", "filename", "mime_type", "data_base64"],
  create_lore: ["name", "body", "attributes", "admin_only"],
  create_npc: ["name", "body", "attributes", "admin_only"],
  create_location: ["name", "body", "attributes", "admin_only"],
  create_item: ["name", "body", "attributes", "admin_only"],
  create_monster: ["name", "body", "attributes", "admin_only", "xp_value", "is_core"],
  update_entity: ["entity_id", "revision", "name", "body", "attributes", "admin_only", "is_campaign_document"],
  upload_asset: ["filename", "mime_type", "data_base64"],
  attach_asset: ["entity_id", "asset_id"],
  upload_entity_image: ["entity_id", "revision", "filename", "mime_type", "data_base64", "mode", "title"],
  upload_map: ["name", "description", "map_type", "visibility", "parent_map_id", "admin_only", "image_url", "filename", "mime_type", "data_base64"],
  set_status: ["entity_id", "revision", "status"],
  search_missions: ["query", "status", "limit", "offset", "mission_kind"], get_mission: ["mission_id"],
  create_mission: ["grade", "title", "committente", "ubicazione", "paga", "urgenza", "description", "points_reward", "mission_kind"],
  update_mission: ["mission_id", "expected_updated_at", "grade", "title", "committente", "ubicazione", "paga", "urgenza", "description", "points_reward"],
  set_mission_status: ["mission_id", "expected_updated_at", "status"], complete_mission: ["mission_id", "expected_updated_at", "guild_id", "treasure_gp", "treasure_sp", "treasure_cp"],
  reopen_mission: ["mission_id", "expected_updated_at"], delete_mission: ["mission_id", "expected_updated_at"],
  list_mission_encounters: ["mission_id"], create_mission_encounter: ["mission_id", "name", "notes"],
  update_mission_encounter: ["encounter_id", "name", "notes"], delete_mission_encounter: ["encounter_id"],
  replace_encounter_monsters: ["encounter_id", "monsters"], link_mission_resource: ["mission_id", "resource_type", "resource_id", "action", "unlink"],
  list_mission_resources: ["mission_id", "resource_type", "limit", "offset"],
  list_sessions: ["session_id", "limit", "offset"],
  prepare_session_close: ["session_id", "attendance", "xp_gained", "per_player_xp_awards", "elapsed_hours", "summary", "gm_private_notes"],
  close_session: ["session_id", "attendance", "xp_gained", "per_player_xp_awards", "elapsed_hours", "summary", "gm_private_notes", "confirm_close", "proposal_token", "proposal_updated_at"],
};

export function validate(raw: unknown): { operation: Operation; args: Record<string, any> } {
  const fail = (): never => { throw new ApiError(400, "Invalid input"); };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail();
  const r = raw as Record<string, any>;
  if (Object.keys(r).some((key) => !["operation", "args"].includes(key)) || !operations.includes(r.operation)) return fail();
  const args = r.args;
  if (!args || typeof args !== "object" || Array.isArray(args) || typeof args.campaign_id !== "string" || !uuid.test(args.campaign_id)) return fail();
  const operation = r.operation as Operation;
  if (Object.keys(args).some((key) => key !== "campaign_id" && !fields[operation].includes(key))) return fail();
  for (const key of ["city_id", "venue_id", "entity_id", "asset_id", "map_id", "source_id", "target_id", "target_map_id", "mission_id", "guild_id", "encounter_id", "resource_id"]) if (args[key] !== undefined && (typeof args[key] !== "string" || !uuid.test(args[key]))) return fail();
  if (["prepare_session_close", "close_session"].includes(operation) && (typeof args.session_id !== "string" || !uuid.test(args.session_id))) return fail();
  if (operation === "list_sessions" && args.session_id !== undefined && (typeof args.session_id !== "string" || !uuid.test(args.session_id))) return fail();
  if (operation === "list_sessions" && ((args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 50)) || (args.offset !== undefined && (!Number.isInteger(args.offset) || args.offset < 0 || args.offset > 10000)))) return fail();
  if (["prepare_session_close", "close_session"].includes(operation)) {
    if (typeof args.summary !== "string" || !args.summary.trim() || args.summary.length > 10000) return fail();
    if (args.gm_private_notes !== undefined && args.gm_private_notes !== null && (typeof args.gm_private_notes !== "string" || args.gm_private_notes.length > 20000)) return fail();
    if (!Number.isInteger(args.xp_gained) || args.xp_gained < 0 || !Number.isInteger(args.elapsed_hours) || args.elapsed_hours < 0 || args.elapsed_hours > 10000) return fail();
    if (!args.attendance || typeof args.attendance !== "object" || Array.isArray(args.attendance) || Object.values(args.attendance).some((value) => value !== "attended" && value !== "absent")) return fail();
    if (args.per_player_xp_awards !== undefined && (!Array.isArray(args.per_player_xp_awards) || args.per_player_xp_awards.length > 100 || args.per_player_xp_awards.some((award: any) => !award || typeof award !== "object" || !uuid.test(award.playerId) || !Number.isInteger(award.xp) || award.xp < 0) || new Set(args.per_player_xp_awards.map((award: any) => award.playerId)).size !== args.per_player_xp_awards.length)) return fail();
  }
  if (operation === "close_session" && args.confirm_close !== true) return fail();
  if (operation === "close_session" && (typeof args.proposal_token !== "string" || !/^[a-f0-9]{64}$/.test(args.proposal_token))) return fail();
  if (operation === "close_session" && (typeof args.proposal_updated_at !== "string" || !Number.isFinite(Date.parse(args.proposal_updated_at)))) return fail();
  if (["update_entity", "upload_entity_image", "set_status"].includes(operation) && (!Number.isSafeInteger(args.revision) || args.revision < 1)) return fail();
  if (["create_lore", "create_npc", "create_location", "create_item", "create_monster"].includes(operation) && (args.name === undefined || args.body === undefined)) return fail();
  for (const [key, max] of [["name", 200], ["body", 100000], ["query", 200]] as const) {
    if (args[key] !== undefined && (typeof args[key] !== "string" || args[key].length > max || (key !== "body" && !args[key].trim()))) return fail();
  }
  if (args.collection !== undefined && !["wiki", "documents", "all"].includes(args.collection)) return fail();
  for (const key of ["admin_only", "is_campaign_document"]) if (args[key] !== undefined && typeof args[key] !== "boolean") return fail();
  if (args.is_core !== undefined && typeof args.is_core !== "boolean") return fail();
  if (args.xp_value !== undefined && (!Number.isInteger(args.xp_value) || args.xp_value < 0)) return fail();
  if (args.attributes !== undefined && (!args.attributes || typeof args.attributes !== "object" || Array.isArray(args.attributes) || JSON.stringify(args.attributes).length > 20000)) return fail();
  if (operation === "update_entity" && !["name", "body", "attributes", "admin_only", "is_campaign_document"].some((key) => args[key] !== undefined)) return fail();
  if (operation === "set_status" && !statuses.includes(args.status)) return fail();
  if (["read_entity_images", "read_map_image"].includes(operation)) {
    if (args[operation === "read_entity_images" ? "entity_id" : "map_id"] === undefined) return fail();
    if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 3)) return fail();
    if (args.offset !== undefined && (!Number.isInteger(args.offset) || args.offset < 0 || args.offset > 10000)) return fail();
  }
  if (operation === "search_lore") {
    if (args.query === undefined) return fail();
    if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 50)) return fail();
    if (args.offset !== undefined && (!Number.isInteger(args.offset) || args.offset < 0 || args.offset > 10000)) return fail();
  }
  if (operation === "create_extra" && (!args.city_id || !args.name || args.name.length > 120)) return fail();
  if (operation === "list_extras" || operation === "list_wiki_relationships") {
    if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 100)) return fail();
    if (args.offset !== undefined && (!Number.isInteger(args.offset) || args.offset < 0 || args.offset > 10000)) return fail();
  }
  if (operation === "upsert_wiki_relationship") {
    if (typeof args.source_id !== "string" || !uuid.test(args.source_id)) return fail();
    if ((args.target_id === undefined) === (args.target_map_id === undefined)) return fail();
    if (args.target_id === args.source_id) return fail();
    if (typeof args.label !== "string" || !args.label.trim() || args.label.length > 200) return fail();
  }
  if (operation === "search_maps") {
    if (args.query !== undefined && (typeof args.query !== "string" || !args.query.trim() || args.query.length > 200)) return fail();
    if (args.map_type !== undefined && !["world", "continent", "city", "dungeon", "district", "building"].includes(args.map_type)) return fail();
    if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 100)) return fail();
    if (args.offset !== undefined && (!Number.isInteger(args.offset) || args.offset < 0 || args.offset > 10000)) return fail();
  }
  if (operation === "search_missions") {
    if (args.query !== undefined && (typeof args.query !== "string" || args.query.length > 200)) return fail();
    if (args.status !== undefined && !["open", "in_progress", "completed"].includes(args.status)) return fail();
    if (args.mission_kind !== undefined && !["organization", "personal", "all"].includes(args.mission_kind)) return fail();
    if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 50)) return fail();
    if (args.offset !== undefined && (!Number.isInteger(args.offset) || args.offset < 0 || args.offset > 10000)) return fail();
  }
  const missionText = ["grade", "title", "committente", "ubicazione", "paga", "urgenza", "description"];
  if (operation === "create_mission") {
    if (args.mission_kind !== undefined && !["organization", "personal"].includes(args.mission_kind)) return fail();
    const isPersonal = args.mission_kind === "personal";
    if (isPersonal) {
      if (typeof args.title !== "string" || !args.title.trim() || args.title.length > 200) return fail();
      if (typeof args.description !== "string" || !args.description.trim() || args.description.length > 100000) return fail();
      for (const key of ["grade", "committente", "ubicazione", "paga", "urgenza"] as const) {
        if (args[key] !== undefined && typeof args[key] !== "string") return fail();
      }
      if (args.points_reward !== undefined && args.points_reward !== 0) return fail();
    } else {
      if (missionText.some((key) => typeof args[key] !== "string" || !args[key].trim())) return fail();
    }
  }
  if (["create_mission", "update_mission"].includes(operation) && args.points_reward !== undefined && (!Number.isInteger(args.points_reward) || args.points_reward < 0)) return fail();
  if (operation === "update_mission" && ![...missionText, "points_reward"].some((key) => args[key] !== undefined)) return fail();
  if (["update_mission", "set_mission_status", "complete_mission", "reopen_mission", "delete_mission"].includes(operation) && (typeof args.expected_updated_at !== "string" || !args.expected_updated_at.trim())) return fail();
  if (operation === "set_mission_status" && !["open", "in_progress"].includes(args.status)) return fail();
  for (const key of ["treasure_gp", "treasure_sp", "treasure_cp"]) if (args[key] !== undefined && (!Number.isInteger(args[key]) || args[key] < 0)) return fail();
  if (["create_mission_encounter", "update_mission_encounter"].includes(operation) && (typeof args.name !== "string" || !args.name.trim() || args.name.length > 200)) return fail();
  if (args.notes !== undefined && args.notes !== null && (typeof args.notes !== "string" || args.notes.length > 10000)) return fail();
  if (operation === "replace_encounter_monsters" && (!Array.isArray(args.monsters) || args.monsters.length > 100 || args.monsters.some((monster: any) => !monster || typeof monster !== "object" || !uuid.test(monster.wiki_entity_id) || !Number.isInteger(monster.quantity) || monster.quantity < 1))) return fail();
  if (operation === "link_mission_resource") {
    if (!["wiki", "exploration_map", "scene"].includes(args.resource_type)) return fail();
    if (args.action !== undefined && !["link", "unlink"].includes(args.action)) return fail();
    if (args.unlink !== undefined && typeof args.unlink !== "boolean") return fail();
  }
  if (operation === "list_mission_resources") {
    if (args.resource_type !== undefined && !["wiki", "exploration_map", "scene"].includes(args.resource_type)) return fail();
    if (args.limit !== undefined && (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 100)) return fail();
    if (args.offset !== undefined && (!Number.isInteger(args.offset) || args.offset < 0 || args.offset > 10000)) return fail();
  }
  if (operation === "upload_asset") {
    if (typeof args.filename !== "string" || !/^[\w .-]+$/.test(args.filename) || args.filename.includes("..")) return fail();
    if (!(["image/png", "image/jpeg", "image/webp", "application/pdf"] as string[]).includes(args.mime_type)) return fail();
    if (typeof args.data_base64 !== "string" || args.data_base64.length > 699052 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(args.data_base64)) return fail();
    const bytes = Buffer.from(args.data_base64, "base64");
    if (!bytes.length || bytes.length > 524288 || bytes.toString("base64") !== args.data_base64) return fail();
    const validSignature = args.mime_type === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) :
      args.mime_type === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 :
      args.mime_type === "image/webp" ? bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" : bytes.toString("ascii", 0, 5) === "%PDF-";
    if (!validSignature) return fail();
  }
  if (operation === "upload_map_image") {
    if (args.map_id === undefined || typeof args.expected_updated_at !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(args.expected_updated_at) || !Number.isFinite(Date.parse(args.expected_updated_at))) return fail();
  }
  if (operation === "upload_entity_image" || operation === "upload_map_image" || operation === "create_extra") {
    if (args.mode !== undefined && !["primary", "gallery"].includes(args.mode)) return fail();
    if (args.title !== undefined && (typeof args.title !== "string" || args.title.length > 200)) return fail();
    if (typeof args.filename !== "string" || args.filename.length > 120 || !/^[\w .-]+$/.test(args.filename) || args.filename.includes("..")) return fail();
    if (!["image/png", "image/jpeg", "image/webp"].includes(args.mime_type)) return fail();
    if (typeof args.data_base64 !== "string" || args.data_base64.length > 4194304 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(args.data_base64)) return fail();
    const bytes = Buffer.from(args.data_base64, "base64");
    const validSignature = args.mime_type === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) :
      args.mime_type === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 :
      bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    if (!bytes.length || bytes.length > 3145728 || bytes.toString("base64") !== args.data_base64 || !validSignature) return fail();
  }
  if (operation === "upload_map") {
    if (typeof args.name !== "string" || !args.name.trim() || args.name.length > 200) return fail();
    if (args.description !== undefined && (typeof args.description !== "string" || args.description.length > 10000)) return fail();
    if (args.map_type !== undefined && !["world", "continent", "city", "dungeon", "district", "building"].includes(args.map_type)) return fail();
    if (args.visibility !== undefined && !["secret", "public"].includes(args.visibility)) return fail();
    if (args.admin_only !== undefined && typeof args.admin_only !== "boolean") return fail();
    if (args.parent_map_id !== undefined && (typeof args.parent_map_id !== "string" || !uuid.test(args.parent_map_id))) return fail();
    const hasUrl = typeof args.image_url === "string" && !!args.image_url.trim();
    const hasUpload = args.data_base64 !== undefined || args.filename !== undefined || args.mime_type !== undefined;
    if (hasUrl === hasUpload) return fail();
    if (hasUrl) {
      try {
        const url = new URL(args.image_url);
        if (url.protocol !== "https:" || url.username || url.password) return fail();
      } catch { return fail(); }
    } else {
      if (typeof args.filename !== "string" || args.filename.length > 120 || !/^[\w .-]+$/.test(args.filename) || args.filename.includes("..")) return fail();
      if (!["image/png", "image/jpeg", "image/webp"].includes(args.mime_type)) return fail();
      if (typeof args.data_base64 !== "string" || args.data_base64.length > 4194304 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(args.data_base64)) return fail();
      const bytes = Buffer.from(args.data_base64, "base64");
      const validSignature = args.mime_type === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) :
        args.mime_type === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 :
        bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
      if (!bytes.length || bytes.length > 3145728 || bytes.toString("base64") !== args.data_base64 || !validSignature) return fail();
    }
  }
  return { operation, args };
}
