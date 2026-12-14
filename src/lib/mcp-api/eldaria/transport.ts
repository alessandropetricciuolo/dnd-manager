import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

import { ApiError } from "@/lib/mcp-api/contracts";
import { enabled, hashCredential, isResourceHost, json, metadataUrl, origin, scope } from "@/lib/mcp-api/eldaria/oauth";
import { executeEldaria } from "@/lib/mcp-api/eldaria/service";

export function createEldariaServer(tokenHash: string, execute = executeEldaria) {
  const server = new McpServer({ name: "barber-and-dragons-eldaria", version: "1.0.0" }, {
    instructions: "Per riassumere Eldaria, cerca nella memoria e leggi le fonti originali. Distingui i fatti giocati, le voci canoniche e le bozze. Cita le fonti leggibili e segnala le lacune. Salva le nuove sintesi solo come bozze riservate ai master.",
  });
  const register = (name: string, description: string, schema: z.ZodRawShape, readOnly: boolean) => {
    server.registerTool(name, {
      description,
      inputSchema: z.object(schema).strict(),
      annotations: { readOnlyHint: readOnly, destructiveHint: !readOnly, idempotentHint: readOnly, openWorldHint: false },
      _meta: { securitySchemes: [{ type: "oauth2", scopes: [scope] }] },
    }, async (args) => {
      try {
        const data = await execute(tokenHash, name, args);
        return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
      } catch (error) {
        const message = error instanceof ApiError ? error.message : "Operazione Eldaria non disponibile";
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    });
  };

  const pagination = {
    query: z.string().trim().min(1).max(200),
    limit: z.number().int().min(1).max(50).default(20),
    offset: z.number().int().min(0).max(10_000).default(0),
  };
  const id = z.string().uuid();
  const revision = z.number().int().min(1).max(2_147_483_647);
  const summary = {
    title: z.string().trim().min(1).max(200),
    body: z.string().min(1).max(30_000).regex(/^[^\u0000]+$/),
    sources: z.array(z.object({ kind: z.enum(["wiki", "session_summary"]), id }).strict()).min(1).max(20),
  };

  register("search_memory", "Cerca insieme nella Wiki condivisa, nei resoconti delle sessioni concluse e nelle sintesi già salvate. Senza query, elenca le fonti aggiornate più di recente.", {
    ...pagination, query: z.string().trim().max(200).default(""),
  }, true);
  register("get_session_summary", "Legge il resoconto salvato alla chiusura di una sessione Eldaria.", { session_id: id }, true);
  register("create_memory_summary", "Salva una nuova sintesi come bozza Wiki riservata ai master. Indica le voci Wiki originali e i resoconti di sessione effettivamente consultati.", summary, false);
  register("update_memory_summary", "Aggiorna una bozza di sintesi creata dal tuo account. Usa la revisione corrente, conserva i riferimenti già registrati e aggiungi le nuove fonti originali consultate.", {
    ...summary, entity_id: id, revision,
  }, false);

  register("search_lore", "Cerca voci Wiki di Eldaria per titolo o testo. Restituisce titoli e ID.", pagination, true);
  register("get_entity", "Legge il testo di una voce Wiki di Eldaria e la sua revisione corrente.", {
    entity_id: id,
  }, true);
  register("update_draft_line", "Sostituisce una sola riga della bozza riservata autorizzata. Usa la revisione restituita da get_entity. La prima riga è 1.", {
    entity_id: id,
    revision,
    line_number: z.number().int().min(1).max(2_147_483_647),
    replacement: z.string().max(4000).regex(/^[^\r\n\u0000]*$/),
  }, false);

  return server;
}

export async function handleEldariaMcp(request: Request, execute = executeEldaria) {
  if (!enabled()) return json({ error: "not_found" }, 404);
  const requestOrigin = request.headers.get("origin");
  if (!isResourceHost(request) || (requestOrigin && requestOrigin !== origin)) {
    return json({ error: "invalid_origin" }, 403);
  }

  try {
    const bearer = request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i);
    if (!bearer) throw new ApiError(401, "Accesso OAuth richiesto");
    const tokenHash = hashCredential(bearer[1]);
    await execute(tokenHash, "authorize_transport");
    // This stateless endpoint does not offer a dedicated SSE stream or session deletion.
    if (request.method !== "POST") {
      const response = json({ error: "method_not_allowed" }, 405);
      response.headers.set("Allow", "POST");
      return response;
    }
    const server = createEldariaServer(tokenHash, execute);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request);
      response.headers.set("Cache-Control", "no-store");
      return response;
    } finally {
      await server.close();
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      const response = json({ error: "invalid_token" }, 401);
      response.headers.set("WWW-Authenticate", `Bearer resource_metadata="${metadataUrl}", scope="${scope}"`);
      return response;
    }
    return json({ error: "temporarily_unavailable" }, 503);
  }
}
