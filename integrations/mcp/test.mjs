import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer, backendClient, definitions } from "./tools.mjs";

const campaign = "11111111-1111-4111-8111-111111111111";

test("MCP exposes one personal Admin surface with admin_only contracts", async () => {
  const calls = [];
  const server = createServer(async (name, args) => { calls.push([name, args]); return { ok: true }; });
  const client = new Client({ name: "m6-test", version: "1" });
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport); await client.connect(clientTransport);
  try {
    const listed = await client.listTools();
    assert.equal(listed.tools.length, Object.keys(definitions).length);
    assert.ok(listed.tools.some((tool) => tool.name === "prepare_session_close"));
    assert.equal(listed.tools.find((tool) => tool.name === "close_session").inputSchema.properties.confirm_close.const, true);
    assert.equal(listed.tools.find((tool) => tool.name === "search_lore").inputSchema.properties.admin_only.type, "boolean");
    await client.callTool({ name: "search_lore", arguments: { campaign_id: campaign, query: "secret", admin_only: true } });
    assert.equal(calls[0][1].admin_only, true);
  } finally { await client.close(); await server.close(); }
});

test("bridge forwards only a bearer token to the Next API and rejects unsafe backend URLs", async () => {
  assert.throws(() => backendClient("http://untrusted.test", "token"));
  const bridge = backendClient("https://bd.example", "user-token", async (url, options) => {
    assert.equal(url.href, "https://bd.example/api/integrations/content");
    assert.equal(options.headers.Authorization, "Bearer user-token");
    assert.equal(options.redirect, "error");
    return new Response(JSON.stringify({ entities: [] }), { headers: { "content-type": "application/json" } });
  });
  assert.deepEqual(await bridge("search_lore", { campaign_id: campaign, query: "secret" }), { entities: [] });
});

test("MCP transport contains no database or service-role path", async () => {
  const source = await readFile(new URL("./server.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /supabase|service_role|postgres|database/i);
  assert.match(source, /api\/integrations\/content\/auth/);
  assert.match(source, /sessionIdGenerator:\s*undefined/);
  assert.deepEqual(Object.keys(definitions).sort(), ["list_extras", "create_extra", "read_entity_images", "read_map_image", "attach_asset", "close_session", "complete_mission", "create_item", "create_location", "create_lore", "create_mission", "create_mission_encounter", "create_monster", "create_npc", "delete_mission", "delete_mission_encounter", "get_entity", "get_map", "get_mission", "link_mission_resource", "list_mission_encounters", "list_sessions", "list_wiki_relationships", "prepare_session_close", "reopen_mission", "replace_encounter_monsters", "search_lore", "search_maps", "search_missions", "set_mission_status", "set_status", "update_entity", "update_mission", "update_mission_encounter", "upload_asset", "upload_entity_image", "upload_map", "upload_map_image", "upsert_wiki_relationship"].sort());
});


test("bridge delivers native images without duplicating base64 in metadata", async () => {
  const data = "iVBORw0KGgo=";
  const server = createServer(async () => ({ source: { name: "Rudolf" }, references: [{ status: "available", image_index: 0 }], images: [{ type: "image", data, mimeType: "image/png" }] }));
  const client = new Client({ name: "image-test", version: "1" });
  const [st, ct] = InMemoryTransport.createLinkedPair();
  await server.connect(st); await client.connect(ct);
  try {
    const result = await client.callTool({ name: "read_entity_images", arguments: { campaign_id: campaign, entity_id: "22222222-2222-4222-8222-222222222222" } });
    assert.equal(result.content[1].type, "image");
    assert.equal(result.content[1].data, data);
    assert.ok(!result.content[0].text.includes(data));
    assert.equal(result.structuredContent.source.name, "Rudolf");
  } finally { await client.close(); await server.close(); }
});


test("bridge accepts additional Wiki images with an explicit gallery mode", () => {
  const args = definitions.upload_entity_image.schema;
  assert.equal(args.mode.parse("gallery"), "gallery");
  assert.equal(args.mode.parse(undefined), undefined);
  assert.throws(() => args.mode.parse("invalid"));
  assert.equal(args.title.parse("Extra"), "Extra");
  assert.match(definitions.upload_entity_image.description, /preserving the cover/);
});
