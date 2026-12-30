import Link from "next/link";
import { redirect } from "next/navigation";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { History } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { ADMIN_PAGE_SHELL } from "@/lib/layout/shell-classes";
import type { Database } from "@/types/database.types";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { createSupabaseServerClient } from "@/utils/supabase/server";

export const dynamic = "force-dynamic";

type Event = Database["public"]["Views"]["admin_operation_log"]["Row"];
type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type Params = Record<string, string | string[] | undefined>;
const zone = "Europe/Rome";
const pageSize = 50;
const path = "/admin/operations";
const categories: Record<string, string> = {
  wiki: "Wiki", relationship: "Relazioni Wiki", access: "Accessi Wiki",
  role: "Ruoli", member: "Membri", party: "Gruppi", character: "Personaggi",
};
const actions: Record<string, string> = {
  insert: "Creazione", update: "Modifica", delete: "Eliminazione", visibility: "Visibilità",
  archive: "Archiviazione", restore: "Ripristino",
  assign: "Assegnazione PG", unassign: "Rimozione assegnazione", move: "Cambio gruppo", xp: "Variazione PE",
};
const origins: Record<string, string> = {
  web: "Web", mobile: "App", command_center: "Command Center", mcp: "MCP",
};
const fieldNames: Record<string, string> = {
  name: "Nome", type: "Tipo", content: "Contenuto", attributes: "Attributi", tags: "Tag",
  image_url: "Immagine", visibility: "Visibilità", is_secret: "Segreto", admin_only: "Solo Admin",
  archived_at: "Archivio", global_status: "Stato globale", mcp_status: "Stato", linked_mission_id: "Missione",
  is_core: "Voce principale", xp_value: "PE", include_in_campaign_ai_memory: "Memoria AI",
  is_campaign_document: "Documento di campagna", template_id: "Modello", custom_fields: "Campi personalizzati",
  system_tags: "Tag di sistema", metadata: "Metadati", sort_order: "Ordine", telegram_fallback_id: "Allegato",
  source_id: "Origine relazione", target_id: "Destinazione", target_map_id: "Mappa", relation_kind: "Tipo di relazione",
  label: "Etichetta", role: "Ruolo", party_id: "Gruppo", color: "Colore", description: "Descrizione",
  assigned_to: "Giocatore", current_xp: "PE", xp_earned: "PE", level: "Livello", character_class: "Classe",
  class_subclass: "Classe e sottoclasse", race_slug: "Razza", subclass_slug: "Sottoclasse",
  background_slug: "Background", background: "Retroscena", sheet_file_path: "PDF scheda", rules_snapshot: "Scheda",
};
const values: Record<string, string> = {
  admin: "Admin", gm: "Master", player: "Giocatore", public: "Pubblica", secret: "Segreta",
  selective: "Selettiva", true: "Sì", false: "No",
};

function eventLabel(event: Event) {
  if (event.category === "role") return "Cambio ruolo";
  if (event.category === "access") return event.action === "delete" ? "Accesso revocato" : "Accesso concesso";
  if (event.category === "member" && event.action === "insert") return "Membro aggiunto";
  if (event.category === "member" && event.action === "delete") return "Membro rimosso";
  if (event.category === "character" && event.action === "assign" && event.previous_player_id) return "Riassegnazione PG";
  return actions[event.action] ?? event.action;
}

function reference(name: string | null, id: string | null) {
  return name || (id ? `ID ${id.slice(0, 8)}` : "Sconosciuto");
}

function fieldValue(event: Event, field: string, before: boolean) {
  const value = (before ? event.previous_values : event.new_values)[field];
  if (value == null) return "—";
  if (field === "assigned_to") {
    return reference(before ? event.previous_player_name : event.player_name, String(value));
  }
  if (field === "party_id") {
    return reference(before ? event.previous_party_name : event.new_party_name, String(value));
  }
  return values[String(value)] ?? String(value);
}

function Details({ event }: { event: Event }) {
  const changed = event.fields.length ? event.fields : Object.keys(event.action === "delete" ? event.previous_values : event.new_values);
  return (
    <details className="text-sm text-barber-paper/80">
      <summary className="cursor-pointer text-barber-gold">Dettagli</summary>
      <div className="mt-2 space-y-1 break-words">
        {event.historical && <p>Storico Wiki. Il nome è quello attuale. I campi modificati non sono disponibili.</p>}
        {event.revision != null && <p>Revisione {event.revision}</p>}
        {changed.map((field) => (
          <p key={field}>
            {fieldNames[field] ?? field}
            {event.action === "delete" && <span className="ml-2">{fieldValue(event, field, true)}</span>}
            {field in event.new_values && (
              <span className="ml-2 text-barber-paper">
                {event.action === "update" || field in event.previous_values ? fieldValue(event, field, true) + " → " : ""}
                {fieldValue(event, field, false)}
              </span>
            )}
          </p>
        ))}
        <p className="break-all text-xs text-barber-paper/60">ID elemento {event.subject_id}</p>
        {event.actor_id && <p className="break-all text-xs text-barber-paper/60">ID autore {event.actor_id}</p>}
      </div>
    </details>
  );
}

function EventRow({ event }: { event: Event }) {
  const player = event.player_id ?? event.previous_player_id;
  const playerName = event.player_id ? event.player_name : event.previous_player_name;
  const subject = event.category === "role" || event.category === "member"
    ? reference(playerName, player)
    : reference(event.subject_label, event.subject_id);
  return (
    <tr className="border-t border-barber-gold/15 align-top text-sm text-barber-paper">
      <td className="whitespace-nowrap p-3">
        <time dateTime={event.occurred_at}>{formatInTimeZone(event.occurred_at, zone, "dd/MM/yyyy HH:mm:ss")}</time>
        <div className="text-xs text-barber-paper/60">{event.historical ? "Storico Wiki" : origins[event.origin ?? ""] ?? "Origine sconosciuta"}</div>
      </td>
      <td className="p-3">{reference(event.actor_name, event.actor_id)}</td>
      <td className="p-3">
        {eventLabel(event)}
        <div className="text-xs text-barber-paper/65">{categories[event.category]}</div>
      </td>
      <td className="min-w-40 max-w-xs break-words p-3">
        {subject}
        {event.related_id && <span> → {reference(event.related_name, event.related_id)}</span>}
        {player && event.category !== "role" && event.category !== "member" && (
          <div className="text-xs text-barber-paper/70">{reference(playerName, player)}</div>
        )}
      </td>
      <td className="p-3">{event.campaign_id ? reference(event.campaign_name, event.campaign_id) : "—"}</td>
      <td className="min-w-44 max-w-xs p-3"><Details event={event} /></td>
    </tr>
  );
}

function readFilters(params: Params) {
  const filters = new URLSearchParams();
  for (const key of ["actor", "player", "campaign", "from", "to", "category", "action", "origin"]) {
    const value = params[key];
    if (typeof value !== "string" || !value) continue;
    if (key === "from" || key === "to") {
      if (!z.string().date().safeParse(value).success) continue;
    } else if (key === "category" || key === "action" || key === "origin") {
      const options = { category: categories, action: actions, origin: origins }[key];
      if (!Object.hasOwn(options, value)) continue;
    } else if (!z.string().uuid().safeParse(value).success) continue;
    filters.set(key, value);
  }
  return filters;
}

function Filter({ label, name, value, options }: {
  label: string;
  name: string;
  value: string;
  options?: Record<string, string>;
}) {
  const style = "mt-1 block w-full rounded-md border border-barber-gold/30 bg-barber-dark px-2 py-2 text-sm text-barber-paper";
  return (
    <label className="min-w-0 text-xs text-barber-paper/75">
      {label}
      {options ? (
        <select name={name} defaultValue={value} className={style}>
          <option value="">Tutti</option>
          {Object.entries(options).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
      ) : <input name={name} type="date" defaultValue={value} className={style} />}
    </label>
  );
}

export default async function OperationsPage({ searchParams }: { searchParams: Params }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");
  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).single()
    .overrideTypes<Pick<Profile, "role">, { merge: false }>();
  if (profile?.role !== "admin") redirect("/dashboard");

  const filters = readFilters(searchParams);
  const get = (key: string) => filters.get(key) ?? "";
  const requestedPage = Number(searchParams.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 100000 ? requestedPage : 1;
  const start = (page - 1) * pageSize;
  let query = admin.from("admin_operation_log").select("*", { count: "exact" })
    .order("occurred_at", { ascending: false }).order("event_key", { ascending: false })
    .range(start, start + pageSize - 1);
  if (get("from")) query = query.gte("occurred_at", fromZonedTime(get("from") + "T00:00:00", zone).toISOString());
  if (get("to")) {
    const next = new Date(get("to") + "T00:00:00Z");
    next.setUTCDate(next.getUTCDate() + 1);
    query = query.lt("occurred_at", fromZonedTime(next.toISOString().slice(0, 10) + "T00:00:00", zone).toISOString());
  }
  if (get("actor")) query = query.eq("actor_id", get("actor"));
  if (get("player")) query = query.or(`player_id.eq.${get("player")},previous_player_id.eq.${get("player")}`);
  if (get("campaign")) query = query.eq("campaign_id", get("campaign"));
  if (get("category")) query = query.eq("category", get("category"));
  if (get("action")) query = query.eq("action", get("action"));
  if (get("origin")) query = query.eq("origin", get("origin"));

  const [events, profiles, campaigns] = await Promise.all([
    query.overrideTypes<Event[], { merge: false }>(),
    admin.from("profiles").select("id,first_name,last_name,display_name,nickname").order("last_name").order("first_name")
      .overrideTypes<Pick<Profile, "id" | "first_name" | "last_name" | "display_name" | "nickname">[], { merge: false }>(),
    admin.from("campaigns").select("id,name").order("name")
      .overrideTypes<{ id: string; name: string }[], { merge: false }>(),
  ]);
  if (events.error || profiles.error || campaigns.error) {
    return <p role="alert" className={ADMIN_PAGE_SHELL}>Impossibile caricare il registro delle operazioni. Riprova.</p>;
  }
  const people = Object.fromEntries(profiles.data.map((p) => [
    p.id, reference([p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.display_name || p.nickname, p.id),
  ]));
  const campaignNames = Object.fromEntries(campaigns.data.map((c) => [c.id, c.name]));
  const total = events.count ?? 0;
  if (page > 1 && start >= total) redirect(path + "?" + filters.toString());
  const pageLink = (n: number) => {
    const params = new URLSearchParams(filters);
    params.set("page", String(n));
    return path + "?" + params.toString();
  };
  return (
    <div className={ADMIN_PAGE_SHELL}>
      <div className="space-y-4">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-barber-paper">
          <History className="h-6 w-6 text-barber-gold" /> Registro operazioni
        </h1>
        <form action={path} method="get" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
          <Filter label="Dal" name="from" value={get("from")} />
          <Filter label="Al" name="to" value={get("to")} />
          <Filter label="Autore" name="actor" value={get("actor")} options={people} />
          <Filter label="Giocatore coinvolto" name="player" value={get("player")} options={people} />
          <Filter label="Campagna" name="campaign" value={get("campaign")} options={campaignNames} />
          <Filter label="Ambito" name="category" value={get("category")} options={categories} />
          <Filter label="Operazione" name="action" value={get("action")} options={actions} />
          <Filter label="Origine" name="origin" value={get("origin")} options={origins} />
          <div className="flex items-end gap-3">
            <Button type="submit">Filtra</Button>
            <Link href={path} className="pb-2 text-sm text-barber-gold">Azzera</Link>
          </div>
        </form>
        <div className="flex items-center justify-between text-sm text-barber-paper/75">
          <span>{total.toLocaleString("it-IT")} operazioni</span>
          <span>Ora italiana</span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-barber-gold/25">
          <table className="w-full text-left">
            <thead className="text-sm text-barber-gold">
              <tr>
                {["Data e origine", "Autore", "Azione", "Elemento o giocatore", "Campagna", "Modifica"].map((label) => (
                  <th scope="col" className="p-3 font-medium" key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.data.map((event) => <EventRow key={event.event_key} event={event} />)}
              {!events.data.length && <tr><td colSpan={6} className="p-5 text-barber-paper/75">Nessuna operazione trovata.</td></tr>}
            </tbody>
          </table>
        </div>
        <nav aria-label="Pagine del registro" className="flex items-center justify-end gap-4 text-sm text-barber-paper">
          {page > 1 && <Link className="text-barber-gold" href={pageLink(page - 1)}>Precedente</Link>}
          {total > 0 && <span>Pagina {page} di {Math.ceil(total / pageSize)}</span>}
          {start + pageSize < total && <Link className="text-barber-gold" href={pageLink(page + 1)}>Successiva</Link>}
        </nav>
      </div>
    </div>
  );
}
