import { mapProjectionImageUrl } from "../maps/projection";
import type { getRegiaData } from "@/app/campaigns/wiki-geography-actions";
import type { GmGalleryItem } from "@/app/campaigns/wiki-actions";
import {
  buildGeographyIndex,
  getGeographyContext,
  getGeographyNeighbors,
  getGeographyPath,
  type GeographyMap,
  normalizeGeographyLabel,
  relationshipKind,
  type GeographyIndex,
  type GeographyRelationship,
  type GeographySelection,
  type WikiGeographyData,
} from "./geography";

export type RegiaData = Extract<
  Awaited<ReturnType<typeof getRegiaData>>,
  { success: true }
>["data"];
export type Entry = {
  id: string;
  name: string;
  type: string;
  admin: boolean;
  contextNote?: string;
  media: GmGalleryItem[];
  links: Map<string, string[]>;
  search: string;
  mission?: string | null;
  body: string;
};
export const clean = (text: string) =>
  normalizeGeographyLabel(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const key = (s: GeographySelection) =>
  s.kind === "map" ? "map-" + s.id : s.id;

// These links help the GM recall a scene without asserting physical presence.
function contextNote(index: GeographyIndex, r: GeographyRelationship) {
  const label = normalizeGeographyLabel(r.label);
  const kind = relationshipKind(index, r);
  if (kind === "temporary") return label.includes("situazione iniziale preparata") ? "Scena preparata" : "Di passaggio";
  if (kind === "historical") {
    if (label.includes("scomparsa")) return "Scomparsa · ultima residenza";
    return label.startsWith("ultima residenza") ? "Ultima residenza" : "In passato";
  }
  if (kind === "origin") return "Provenienza";
  if (r.kind) return;
  if (label === "riferimento geografico — posizione attuale sconosciuta") return "Posizione ignota";
  if (label === "collegamento astrale") return "Altro piano";
  if (label === "contesto della vicenda") return "Vicenda";
  if (index.entities.get(r.sourceId)?.type === "location" &&
      ["raffigura", "dettaglio della parete orientale", "schema funzionale del circuito",
       "rappresenta la sala delle colate", "mappa corrispondente nell'atlante"].includes(label)) return "Immagine del luogo";
}

function groupCities(index: GeographyIndex) {
  const groups = new Map<string, { id: string; name: string; cities: GeographyMap[] }>();
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, "it");
  for (const city of index.maps.values()) {
    if (city.mapType !== "city") continue;
    const continent = getGeographyPath(index, city.id).find(m => m.mapType === "continent");
    const id = continent?.id ?? "";
    const group = groups.get(id) ?? { id, name: continent?.name ?? "Altre città", cities: [] as GeographyMap[] };
    group.cities.push(city);
    groups.set(id, group);
  }
  for (const group of groups.values()) group.cities.sort(byName);
  return [...groups.values()].sort((a, b) => Number(!a.id) - Number(!b.id) || byName(a, b));
}

export function buildCatalog(data: RegiaData) {
  const { geo, details, missions } = data;
  const entries = new Map<string, Entry>(),
    media = new Map<string, GmGalleryItem>();
  const titles = new Map(missions.map((m) => [m.id, m.title]));
  function add(id: string, name: string, type: string, admin = false) {
    const d = details[id],
      body = [...new Set([d?.description, d?.body])]
        .filter(Boolean)
        .join("\n\n");
    entries.set(id, {
      id,
      name,
      type,
      admin,
      media: [],
      links: new Map(),
      body,
      mission: d?.missionId,
      search: [
        name,
        body,
        d?.tags.join(" "),
        titles.get(d?.missionId ?? ""),
      ].join(" "),
    });
  }
  for (const e of geo.entities) add(e.id, e.name, e.type, e.adminOnly);
  for (const m of geo.maps) {
    const id = "map-" + m.id;
    add(id, m.name, "map", m.adminOnly);
    if (mapProjectionImageUrl(m.imageUrl))
      media.set(id, {
        id,
        title: m.name,
        image_url: m.imageUrl,
        category: "location",
      });
  }
  for (const item of data.media) {
    if (item.category === "pg") add(item.id, item.title, "pg");
    if (entries.has(item.entity_id ?? item.id)) media.set(item.id, item);
  }
  for (const item of media.values())
    entries.get(item.entity_id ?? item.id)?.media.push(item);
  function connect(a: string, b: string, label: string) {
    const source = entries.get(a),
      target = entries.get(b);
    if (!source || !target || a === b) return;
    source.links.set(b, [...new Set([...(source.links.get(b) ?? []), label])]);
  }
  for (const r of geo.relationships) {
    const dest = r.targetId ?? "map-" + r.targetMapId;
    connect(r.sourceId, dest, "→ " + r.label);
    connect(dest, r.sourceId, "← " + r.label);
  }
  for (const m of geo.maps) {
    const id = "map-" + m.id;
    if (m.parentId) {
      connect(id, "map-" + m.parentId, "Parte di");
      connect("map-" + m.parentId, id, "Contiene");
    }
    if (m.wikiEntityId) {
      connect(id, m.wikiEntityId, "Scheda Wiki");
      connect(m.wikiEntityId, id, "Mappa");
    }
  }
  for (const e of entries.values())
    e.search = clean(
      [
        e.search,
        ...e.media.map((item) => item.title),
        ...Array.from(
          e.links,
          ([id, labels]) => entries.get(id)?.name + " " + labels.join(" "),
        ),
      ].join(" "),
    );
  const index = buildGeographyIndex(geo);
  const all = [...entries.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "it"),
  );
  const contextual = geo.relationships.flatMap(r => {
    const note = contextNote(index, r);
    if (!note) return [];
    const source = index.entities.get(r.sourceId);
    const target = r.targetId ? index.entities.get(r.targetId) : undefined;
    if (!source || (!target && !index.maps.has(r.targetMapId ?? ""))) return [];
    const inverse = !r.kind && source.type === "location" && target?.type === "npc"
      && normalizeGeographyLabel(r.label) === "viaggiatore di passaggio";
    const place = inverse ? source.id : target?.id;
    const map = r.targetMapId ?? (place && index.wikiToMap.get(place));
    return [{
      place: place && (index.wikiToPlace.get(place) ?? place),
      map,
      id: inverse ? target.id : source.id,
      note,
    }];
  });
  const cached = new Map<string, Entry[]>();
  function related(id: string) {
    const e = entries.get(id);
    if (!e) return all;
    const hit = cached.get(id);
    if (hit) return hit;
    const mapId = e.type === "map" ? id.slice(4) : index.wikiToMap.get(id);
    const ids = new Set<string>();
    const notes = new Map<string, string>();
    const places = new Set<string>([index.wikiToPlace.get(id) ?? id]);
    if (mapId) {
      const ctx = getGeographyContext(geo, index, mapId);
      for (const child of [...ctx.children, ...ctx.local]) ids.add(key(child));
      for (const local of ctx.local) {
        if (local.type === "location") places.add(local.id);
      }
    }
    for (const ref of contextual) {
      const direct = (mapId && ref.map === mapId) || (ref.place && places.has(ref.place));
      if (!direct || (mapId && ids.has(ref.id))) continue;
      ids.add(ref.id);
      notes.set(ref.id, ref.note);
    }
    if (!mapId || index.maps.get(mapId)?.mapType === "building") {
      for (const link of getGeographyNeighbors(
        geo,
        index,
        mapId ? { kind: "map", id: mapId } : { kind: "wiki", id },
      ))
        ids.add(key(link.entry));
    }
    if (!mapId) for (const k of e.links.keys()) ids.add(k);
    const result = all.filter((x) => x.id !== id && ids.has(x.id))
      .map(x => notes.has(x.id) ? { ...x, contextNote: notes.get(x.id) } : x);
    cached.set(id, result);
    return result;
  }
  return { entries, media, all, related, index, territories: groupCities(index) };
}
export function searchEntries(all: Entry[], query: string) {
  const words = clean(query).split(" ").filter(Boolean);
  const rank = (e: Entry) =>
    words.reduce((n, w) => n + Number(clean(e.name).includes(w)), 0);
  return all
    .filter((e) => words.every((w) => e.search.includes(w)))
    .sort((a, b) => rank(b) - rank(a));
}
export type View = {
  context: string;
  selected: string;
  mediaId?: string;
  query: string;
  filter: string;
  mission: string;
  compact: boolean;
  scroll: number;
};
export const view = (context = ""): View => ({
  context,
  selected: context,
  query: "",
  filter: "",
  mission: "",
  compact: false,
  scroll: 0,
});
export const newTab = (context = "") => ({
  history: [view(context)],
  cursor: 0,
});
export type Tab = ReturnType<typeof newTab>;
export function explore(tab: Tab, id: string): Tab {
  const history = [...tab.history.slice(0, tab.cursor + 1), view(id)].slice(
    -50,
  );
  return { history, cursor: history.length - 1 };
}
export const toggleMedia = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
