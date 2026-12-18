import { loadGeography } from "./load-geography";
import { buildGeographyIndex } from "./geography";
import { extraPlaces } from "./extras";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { ApiError } from "@/lib/mcp-api/contracts";
import { uploadImageToTelegram } from "@/lib/telegram-storage";

export const extraColumns =
  "id,name,city_id,venue_id,image_url,promoted_id,revision";

export async function checkVenue(
  db: SupabaseClient,
  campaign: string,
  city: string,
  venue: string | null,
  isAdmin: boolean,
) {
  if (!venue) return;
  const { geo } = await loadGeography(
    campaign,
    { supabase: db, isAdmin, campaign: { name: "" } },
    false,
  );
  const scope = extraPlaces(geo, buildGeographyIndex(geo));
  if (
    !scope.places.get(venue)?.has(city) ||
    !scope.venues.some((v) => v.id === venue)
  )
    throw new ApiError(400, "Il luogo non appartiene alla città selezionata.");
}

export async function createExtra(
  db: SupabaseClient,
  campaign: string,
  name: string,
  city: string,
  venue: string | null,
  file: File,
  isAdmin: boolean,
  upload = uploadImageToTelegram,
) {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean || clean.length > 120 || file.size > 3145728 || !file.size)
    throw new ApiError(400, "Servono nome e ritratto fino a 3 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const valid =
    file.type === "image/png"
      ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      : file.type === "image/jpeg"
        ? bytes.subarray(0, 3).toString("hex") === "ffd8ff"
        : file.type === "image/webp" &&
          bytes.toString("ascii", 0, 4) === "RIFF" &&
          bytes.toString("ascii", 8, 12) === "WEBP";
  if (!valid) throw new ApiError(400, "Scegli un file PNG, JPEG o WebP.");
  const portrait_hash = createHash("sha256").update(bytes).digest("hex");
  const duplicate = new ApiError(
    409,
    "Nome o ritratto già usato nella campagna.",
  );
  const [map, place, portrait, identity, npc] = await Promise.all([
    db
      .from("maps")
      .select("id")
      .eq("campaign_id", campaign)
      .eq("id", city)
      .eq("map_type", "city")
      .maybeSingle(),
    venue
      ? db
          .from("wiki_entities")
          .select("id")
          .eq("campaign_id", campaign)
          .eq("type", "location")
          .eq("id", venue)
          .eq("is_campaign_document", false)
          .is("archived_at", null)
          .maybeSingle()
      : null,
    db
      .from("regia_extras")
      .select("id")
      .eq("campaign_id", campaign)
      .eq("portrait_hash", portrait_hash)
      .limit(1),
    db
      .from("regia_extras")
      .select("id")
      .eq("campaign_id", campaign)
      .ilike("name", clean.replace(/[\\%_]/g, "\\$&"))
      .limit(1),
    db
      .from("wiki_entities")
      .select("id")
      .eq("campaign_id", campaign)
      .eq("type", "npc")
      .ilike("name", clean.replace(/[\\%_]/g, "\\$&"))
      .limit(1),
  ]);
  if (!map.data || (venue && !place?.data))
    throw new ApiError(400, "Città o luogo non disponibile.");
  if (portrait.error || identity.error || npc.error)
    throw new ApiError(503, "Archivio non disponibile.");
  if (portrait.data.length || identity.data.length || npc.data.length)
    throw duplicate;
  await checkVenue(db, campaign, city, venue, isAdmin);
  let image_url: string;
  try {
    image_url =
      "/api/tg-image/" + encodeURIComponent(await upload(file, "Comparsa"));
  } catch {
    throw new ApiError(503, "Caricamento del ritratto non riuscito.");
  }
  const { data, error } = await db
    .from("regia_extras")
    .insert({
      campaign_id: campaign,
      name: clean,
      city_id: city,
      venue_id: venue,
      image_url,
      portrait_hash,
    })
    .select(extraColumns)
    .single();
  if (error?.code === "23505") throw duplicate;
  if (error || !data)
    throw new ApiError(503, "Creazione non verificata. Aggiorna l’archivio.");
  return data;
}
