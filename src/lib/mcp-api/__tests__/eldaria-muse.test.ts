import assert from "node:assert/strict";
import test from "node:test";

import { GET as issuerDiscovery } from "@/app/.well-known/oauth-authorization-server/mcp/eldaria/route";
import { GET as resourceDiscovery } from "@/app/.well-known/oauth-protected-resource/mcp/eldaria/route";
import { ApiError } from "../contracts";
import { hashCredential, metadataUrl, museCallback, origin, randomCredential, registerClient, resource, scope } from "../eldaria/oauth";
import { decideAuthorization, issueToken } from "../eldaria/service";
import { handleEldariaMcp } from "../eldaria/transport";

test("Muse-shaped OAuth discovery, registration, consent and Streamable HTTP", async (t) => {
  const values = {
    ELDARIA_MCP_CLIENT_SIGNING_KEY: "ab".repeat(32),
    NEXT_PUBLIC_SUPABASE_URL: "https://db.example.test",
    SUPABASE_SERVICE_ROLE_KEY: "fixture-service-key",
  };
  const names = Object.keys(values) as (keyof typeof values)[];
  const previous = names.map((key) => process.env[key]);
  t.after(() => names.forEach((key, index) => {
    if (previous[index] === undefined) delete process.env[key];
    else process.env[key] = previous[index];
  }));

  const mcpRequest = (message: object, bearer?: string, requestOrigin?: string) => new Request(resource, {
    method: "POST",
    headers: {
      "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(requestOrigin ? { Origin: requestOrigin } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...message }),
  });
  const initialize = {
    method: "initialize",
    params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "muse-custom-connector", version: "1.0" } },
  };
  delete process.env.ELDARIA_MCP_CLIENT_SIGNING_KEY;
  assert.equal((await handleEldariaMcp(mcpRequest(initialize))).status, 404);
  Object.assign(process.env, values);

  const challenge = await handleEldariaMcp(mcpRequest(initialize));
  assert.equal(challenge.status, 401);
  assert.match(challenge.headers.get("WWW-Authenticate") ?? "", /oauth-protected-resource\/mcp\/eldaria/);
  const discovered = await (resourceDiscovery(new Request(metadataUrl))).json();
  assert.deepEqual(discovered.authorization_servers, [resource]);
  const issuer = await issuerDiscovery(new Request(`${origin}/.well-known/oauth-authorization-server/mcp/eldaria`)).json();
  assert.equal(issuer.issuer, resource);
  assert.deepEqual(issuer.code_challenge_methods_supported, ["S256"]);
  assert.deepEqual(issuer.token_endpoint_auth_methods_supported, ["none"]);

  const register = (callback: string) => registerClient(new Request(issuer.registration_endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_name: "Muse", redirect_uris: [callback], token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
  }));
  assert.equal((await register(`${museCallback}/unregistered`)).status, 400);
  const registration = await register(museCallback);
  assert.equal(registration.status, 201);
  const { client_id } = await registration.json();
  const verifier = randomCredential();
  const params = {
    response_type: "code", client_id, redirect_uri: museCallback, code_challenge: hashCredential(verifier),
    code_challenge_method: "S256", state: randomCredential(), resource, scope,
  };
  const form = (url: string, fields: Record<string, string>, requestOrigin?: string) => new Request(url, {
    method: "POST",
    headers: requestOrigin ? { Origin: requestOrigin } : {},
    body: new URLSearchParams(fields),
  });
  const decision = (fields: Record<string, string>, requestOrigin = origin) => form(`${resource}/decision`, {
    ...params, decision: "approve", ...fields,
  }, requestOrigin);
  const gm = async () => ({ grantId: "fixture-grant", email: "gm@example.test" });
  assert.equal((await decideAuthorization(decision({}, "https://example.test"), gm)).status, 403);
  assert.equal((await decideAuthorization(decision({ code_challenge_method: "plain" }), gm)).status, 400);
  const ungranted = await decideAuthorization(decision({}), async () => ({ grantId: undefined, email: "gm2@example.test" }));
  assert.equal(new URL(ungranted.headers.get("location")!).searchParams.get("error"), "access_denied");

  let rpcRequest: Record<string, string> | undefined;
  let storedCode: Record<string, string> | undefined;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const data = JSON.parse(String(init?.body));
    if (path === "/rest/v1/eldaria_mcp_sessions" && init?.method === "POST") {
      storedCode = data;
      return new Response(null, { status: 201 });
    }
    assert.equal(path, "/rest/v1/rpc/eldaria_mcp_exchange");
    rpcRequest = data;
    return Response.json(data.p_hash === storedCode?.code_hash && data.p_challenge === storedCode?.challenge);
  });

  const approval = await decideAuthorization(decision({}), gm);
  assert.equal(approval.status, 303);
  const callback = new URL(approval.headers.get("location")!);
  assert.equal(callback.origin + callback.pathname, museCallback);
  assert.equal(callback.searchParams.get("state"), params.state);
  assert.equal(storedCode?.grant_id, "fixture-grant");
  const code = callback.searchParams.get("code")!;
  assert.equal(storedCode?.code_hash, hashCredential(code));

  const exchange = (extra: Record<string, string> = {}) => issueToken(form(issuer.token_endpoint, {
    grant_type: "authorization_code", client_id, code, code_verifier: verifier, redirect_uri: museCallback, resource, ...extra,
  }));
  assert.equal((await exchange({ resource: `${origin}/mcp` })).status, 400);
  assert.equal((await exchange({ code_verifier: randomCredential() })).status, 400);
  const tokenResult = await exchange();
  assert.equal(tokenResult.status, 200);
  assert.equal(tokenResult.headers.get("Cache-Control"), "no-store");
  const tokens = await tokenResult.json();
  assert.equal(rpcRequest?.p_access, hashCredential(tokens.access_token));
  assert.equal(rpcRequest?.p_refresh, hashCredential(tokens.refresh_token));
  assert.equal(tokens.scope, scope);

  let revoked = false;
  const operations: string[] = [];
  const execute = async (tokenHash: string, operation: string) => {
    if (revoked || tokenHash !== rpcRequest?.p_access) throw new ApiError(401, "Accesso revocato");
    operations.push(operation);
    return operation === "search_lore" ? { entities: [{ id: "fixture-wiki", name: "Voce di prova" }] } : {};
  };
  const request = (message: object) => handleEldariaMcp(mcpRequest(message, tokens.access_token), execute);
  assert.equal((await request(initialize)).status, 200);
  assert.equal((await handleEldariaMcp(mcpRequest(initialize, tokens.access_token, "https://example.test"), execute)).status, 403);
  const tools = await (await request({ method: "tools/list" })).json();
  assert.deepEqual(tools.result.tools.map((tool: { name: string }) => tool.name), [
    "search_memory", "get_session_summary", "create_memory_summary", "update_memory_summary",
    "search_lore", "get_entity", "update_draft_line",
  ]);
  const call = (name: string, args: object) => request({ method: "tools/call", params: { name, arguments: args } });
  const search = await (await call("search_lore", { query: "prova" })).json();
  assert.equal(search.result.structuredContent.entities[0].name, "Voce di prova");
  for (const [name, args] of [
    ["search_lore", { query: "prova", admin_only: true }],
    ["search_lore", { query: "prova", campaign_id: "another-campaign" }],
    ["set_status", {}],
  ] as const) {
    const rejected = await (await call(name, args)).json();
    assert.ok(rejected.error || rejected.result?.isError);
  }
  await call("search_memory", {});
  assert.deepEqual(operations.filter((operation) => operation !== "authorize_transport"), ["search_lore", "search_memory"]);
  revoked = true;
  assert.equal((await call("search_lore", { query: "prova" })).status, 401);
});
