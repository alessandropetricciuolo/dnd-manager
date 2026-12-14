import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { createSupabaseServerClient } from "@/utils/supabase/server";
import { ApiError } from "../contracts";
import { authorizationRequest, enabled, hashCredential, isResourceHost, json, oauthRedirect, origin, randomCredential, readForm, scope, tokenRequest } from "./oauth";

function db(): SupabaseClient {
  return createSupabaseAdminClient();
}

export async function getEldariaOAuthAccount() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return null;
  const { data, error } = await db().from("eldaria_mcp_grants")
    .select("id,profiles!inner(role)").eq("user_id", user.id).eq("profiles.role", "gm").maybeSingle();
  if (error) throw new ApiError(503, "Autorizzazione temporaneamente non disponibile");
  return { email: user.email, grantId: data?.id as string | undefined };
}

export async function decideAuthorization(request: Request, getAccount = getEldariaOAuthAccount) {
  if (!enabled() || !isResourceHost(request)) return json({ error: "not_found" }, 404);
  if (request.headers.get("origin") !== origin) return json({ error: "access_denied" }, 403);

  const form = await readForm(request);
  const parsed = authorizationRequest.safeParse(form);
  if (!parsed.success || (form?.decision !== "approve" && form?.decision !== "deny")) {
    return json({ error: "invalid_request" }, 400);
  }

  const account = await getAccount();
  if (!account?.grantId || form.decision === "deny") return oauthRedirect(parsed.data.state, { error: "access_denied" });

  const code = randomCredential();
  const { error } = await db().from("eldaria_mcp_sessions").insert({
    grant_id: account.grantId,
    client_id: parsed.data.client_id,
    challenge: parsed.data.code_challenge,
    code_hash: hashCredential(code),
  });
  if (error) return json({ error: "temporarily_unavailable" }, 503);
  return oauthRedirect(parsed.data.state, { code });
}

export async function issueToken(request: Request) {
  if (!enabled() || !isResourceHost(request)) return json({ error: "not_found" }, 404);
  const form = await readForm(request);
  if (!form) return json({ error: "invalid_request" }, 400);
  if (form.grant_type !== "authorization_code" && form.grant_type !== "refresh_token") {
    return json({ error: "unsupported_grant_type" }, 400);
  }
  const parsed = tokenRequest.safeParse(form);
  if (!parsed.success) return json({ error: "invalid_grant" }, 400);

  const input = parsed.data;
  const accessToken = randomCredential();
  const refreshToken = randomCredential();
  const exchangingCode = input.grant_type === "authorization_code";
  const { data, error } = await db().rpc("eldaria_mcp_exchange", {
    p_client: input.client_id, p_kind: input.grant_type,
    p_hash: hashCredential(exchangingCode ? input.code : input.refresh_token),
    p_challenge: exchangingCode ? hashCredential(input.code_verifier) : null,
    p_access: hashCredential(accessToken), p_refresh: hashCredential(refreshToken),
  });
  if (error) return json({ error: "temporarily_unavailable" }, 503);
  if (!data) return json({ error: "invalid_grant" }, 400);
  return json({ access_token: accessToken, refresh_token: refreshToken, token_type: "Bearer", expires_in: 3600, scope });
}

const operationErrors = {
  unauthorized: [401, "Accesso MCP scaduto o revocato"],
  not_found: [404, "Voce non disponibile per questa operazione"],
  revision_conflict: [409, "Revisione cambiata. Rileggi la voce prima di modificare la bozza."],
  invalid_summary: [400, "Titolo, corpo e fonti originali sono obbligatori."],
  missing_previous_sources: [400, "Conserva i riferimenti già registrati nella bozza e aggiungi le eventuali nuove fonti."],
  unavailable_sources: [404, "Una o più fonti non sono disponibili per questa sintesi."],
  invalid_line: [400, "Indica una riga esistente e un testo su una sola riga."],
} as const;

export async function executeEldaria(tokenHash: string, operation: string, args: Record<string, unknown> = {}) {
  const { data, error } = await db().rpc("eldaria_mcp_wiki", { p_token: tokenHash, p_operation: operation, p_args: args });
  if (error || !data) throw new ApiError(503, "Servizio Eldaria temporaneamente non disponibile");
  if (data.error) {
    const [status, message] = operationErrors[data.error as keyof typeof operationErrors] ?? [503, "Operazione non disponibile"];
    throw new ApiError(status, message);
  }
  return data;
}
