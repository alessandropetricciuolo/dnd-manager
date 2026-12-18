import { mapProjectionImageUrl } from "../maps/projection";
import type { getRegiaData } from "@/app/campaigns/wiki-geography-actions";
import type { GmGalleryItem } from "@/app/campaigns/wiki-actions";
import {
  buildGeographyIndex,
  getGeographyContext,
  getGeographyNeighbors,
  normalizeGeographyLabel,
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

// Match only the actual destination name. Keep the original label in the dossier.
export function placementData(geo: WikiGeographyData) {
  const names = new Map(
    geo.maps.map((m) => [m.id, normalizeGeographyLabel(m.name)]),
  );
  return {
    ...geo,
    relationships: geo.relationships.map((r) => {
      const match =
        /^(si trova a|vive a|lavora a|opera a|risiede a) (.+)$/.exec(
          normalizeGeographyLabel(r.label),
        );
      return match && r.targetMapId && names.get(r.targetMapId) === match[2]
        ? { ...r, label: match[1] }
        : r;
    }),
  };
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
  const placements = placementData(geo),
    index = buildGeographyIndex(placements);
  const all = [...entries.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "it"),
  );
  const cached = new Map<string, Entry[]>();
  function related(id: string) {
    const e = entries.get(id);
    if (!e) return all;
    const hit = cached.get(id);
    if (hit) return hit;
    const mapId = e.type === "map" ? id.slice(4) : index.wikiToMap.get(id);
    const ids = new Set<string>();
    if (mapId) {
      const ctx = getGeographyContext(placements, index, mapId);
      for (const child of [...ctx.children, ...ctx.local]) ids.add(key(child));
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
    const result = all.filter((x) => x.id !== id && ids.has(x.id));
    cached.set(id, result);
    return result;
  }
  return { entries, media, all, related };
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
