import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const origin = "https://barberanddragons.com";
export const resource = `${origin}/mcp/eldaria`;
export const scope = "eldaria:memory";
export const metadataUrl = `${origin}/.well-known/oauth-protected-resource/mcp/eldaria`;
export const museCallback = "https://agent.meta.ai/api/hatch/oauth/callback";
export const noStore = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

const grantTypes = ["authorization_code", "refresh_token"] as const;
const publicClient = {
  redirect_uris: [museCallback],
  token_endpoint_auth_method: "none",
  grant_types: [...grantTypes],
  response_types: ["code"],
  scope,
};

export const authorizationMetadata = {
  issuer: resource,
  authorization_endpoint: `${resource}/authorize`,
  token_endpoint: `${resource}/token`,
  registration_endpoint: `${resource}/register`,
  scopes_supported: [scope],
  response_types_supported: ["code"],
  response_modes_supported: ["query"],
  authorization_response_iss_parameter_supported: true,
  grant_types_supported: grantTypes,
  token_endpoint_auth_methods_supported: ["none"],
  code_challenge_methods_supported: ["S256"],
};

export const protectedResourceMetadata = {
  resource,
  authorization_servers: [resource],
  scopes_supported: [scope],
  bearer_methods_supported: ["header"],
  resource_documentation: `${origin}/privacy`,
};

function signingKey() {
  const key = process.env.ELDARIA_MCP_CLIENT_SIGNING_KEY;
  return key && /^[0-9a-f]{64}$/.test(key) ? key : null;
}

export function enabled() {
  return signingKey() !== null;
}

export function isResourceHost(request: Request) {
  return (request.headers.get("host") ?? new URL(request.url).host) === new URL(origin).host;
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: noStore });
}

export function availableMetadata(request: Request, data: unknown) {
  return enabled() && isResourceHost(request) ? json(data) : json({ error: "not_found" }, 404);
}

export const randomCredential = () => randomBytes(32).toString("base64url");
export const hashCredential = (value: string) => createHash("sha256").update(value).digest("base64url");
const clientIdFormat = /^muse_[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/;
const credential = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const verifier = z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/);

function clientSignature(nonce: string) {
  const key = signingKey();
  if (!key) throw new Error("Eldaria OAuth is disabled");
  return createHmac("sha256", Buffer.from(key, "hex")).update(`muse-dcr:${museCallback}:${nonce}`).digest("base64url");
}

export function validClient(clientId: string) {
  if (!enabled() || !clientIdFormat.test(clientId)) return false;
  const [nonce, signature] = clientId.split(".");
  return timingSafeEqual(Buffer.from(signature), Buffer.from(clientSignature(nonce)));
}

const registration = z.object({
  redirect_uris: z.tuple([z.literal(museCallback)]),
  token_endpoint_auth_method: z.literal("none").optional(),
  grant_types: z.array(z.enum(grantTypes)).max(2).optional(),
  response_types: z.tuple([z.literal("code")]).optional(),
  scope: z.literal(scope).or(z.literal("")).optional(),
});

export async function registerClient(request: Request) {
  if (!enabled() || !isResourceHost(request)) return json({ error: "not_found" }, 404);
  const input = registration.safeParse(await request.json().catch(() => null));
  if (!input.success) return json({ error: "invalid_client_metadata" }, 400);

  // The registration is stateless and authorizes only this exact public callback.
  const nonce = `muse_${randomCredential()}`;
  return json({ ...publicClient, client_id: `${nonce}.${clientSignature(nonce)}`, client_name: "Muse" }, 201);
}

export const authorizationRequest = z.object({
  response_type: z.literal("code"),
  client_id: z.string().regex(clientIdFormat).refine(validClient),
  redirect_uri: z.literal(museCallback),
  code_challenge: credential,
  code_challenge_method: z.literal("S256"),
  state: z.string().min(1).max(1024),
  scope: z.literal(scope).or(z.literal("")).optional(),
  // Older clients may omit the indicator. Every token remains bound to this resource.
  resource: z.literal(resource).optional(),
});

export const tokenRequest = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("authorization_code"),
    client_id: z.string().regex(clientIdFormat).refine(validClient),
    code: credential,
    code_verifier: verifier,
    redirect_uri: z.literal(museCallback),
    resource: z.literal(resource).optional(),
  }).strict(),
  z.object({
    grant_type: z.literal("refresh_token"),
    client_id: z.string().regex(clientIdFormat).refine(validClient),
    refresh_token: credential,
    scope: z.literal(scope).optional(),
    resource: z.literal(resource).optional(),
  }).strict(),
]);

export async function readForm(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") return null;
  const body = await request.text();
  if (body.length > 8192) return null;
  const params = new URLSearchParams(body);
  if (new Set(params.keys()).size !== [...params.keys()].length) return null;
  return Object.fromEntries(params);
}

export function oauthRedirect(state: string, result: { code: string } | { error: "access_denied" }) {
  const url = new URL(museCallback);
  for (const [key, value] of Object.entries({ ...result, state, iss: resource })) url.searchParams.set(key, value);
  return new Response(null, { status: 303, headers: { ...noStore, Location: url.href } });
}
