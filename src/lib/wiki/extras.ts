import type { GmGalleryItem } from "@/app/campaigns/wiki-actions";
import {
  geographicPlacements,
  getGeographyPath,
  type GeographyIndex,
  type WikiGeographyData,
} from "./geography";

export type Extra = {
  id: string;
  name: string;
  city_id: string;
  venue_id: string | null;
  notes: string;
  image_url: string;
  promoted_id: string | null;
  revision: number;
};
export type Appearance = {
  id: string;
  extra_id: string;
  session_id: string | null;
  party_id: string | null;
  party_name: string | null;
  session_title: string | null;
  shown_at: string;
  met: boolean;
};
export type ExtraData = {
  extras: Extra[];
  history: Appearance[];
  session: {
    id: string;
    party_id: string | null;
    title: string;
    party: string | null;
  } | null;
};
export function extraMedia(x: Extra): GmGalleryItem {
  return {
    id: "extra-" + x.id,
    title: x.name,
    category: "npc",
    image_url: x.image_url,
  };
}

export function extraPlaces(geo: WikiGeographyData, index: GeographyIndex) {
  const cities = geo.maps
    .filter((m) => m.mapType === "city")
    .sort((a, b) => a.name.localeCompare(b.name, "it"));
  const places = new Map<string, Set<string>>();
  const venues = geo.entities
    .filter((e) => e.type === "location")
    .sort((a, b) => a.name.localeCompare(b.name, "it"));
  const placements = geographicPlacements(geo, index);
  for (const city of cities) {
    for (const [location, parents] of placements) {
      if (!parents.has(city.id)) continue;
      for (const id of index.placeWikiIds.get(location) ?? [location]) {
        const ids = places.get(id) ?? new Set<string>();
        ids.add(city.id);
        places.set(id, ids);
      }
    }
  }
  function context(key: string) {
    const mapId = key.startsWith("map-")
      ? key.slice(4)
      : index.wikiToMap.get(key);
    const venue = key.startsWith("map-")
      ? index.mapToWiki.get(key.slice(4))
      : key;
    const venueId =
      venue && index.entities.get(venue)?.type === "location" ? venue : "";
    const city = mapId
      ? getGeographyPath(index, mapId).find((m) => m.mapType === "city")?.id
      : null;
    const ids = places.get(venueId);
    return {
      city: city ?? (ids?.size === 1 ? [...ids][0] : ""),
      venue: venueId,
    };
  }
  return { cities, venues, places, context };
}

export function drawExtra(
  pool: Extra[],
  used: Set<string>,
  drawn: string[],
  random = Math.random,
) {
  const remaining = pool.filter((x) => !drawn.includes(x.id));
  const fresh = remaining.filter((x) => !used.has(x.id));
  const choices = fresh.length ? fresh : remaining;
  return choices[Math.floor(random() * choices.length)] as Extra | undefined;
}

export function seenByGroup(data: ExtraData) {
  const session = data.session;
  return new Set(
    data.history
      .filter(
        (h) =>
          session &&
          (session.party_id
            ? h.party_id === session.party_id
            : h.session_id === session.id),
      )
      .map((h) => h.extra_id),
  );
}
