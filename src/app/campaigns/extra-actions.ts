"use server";

import { createSupabaseServerClient } from "@/utils/supabase/server";
import { checkVenue, createExtra, extraColumns } from "@/lib/wiki/extra-store";
import { ApiError } from "@/lib/mcp-api/contracts";
import { allRows } from "@/lib/wiki/all-rows";
import type { ExtraData } from "@/lib/wiki/extras";

async function authorize(campaign: string) {
  const db = await createSupabaseServerClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) throw Error("Accesso negato");
  const [profile, scope] = await Promise.all([
    db.from("profiles").select("role").eq("id", user.id).single(),
    db.from("campaigns").select("id").eq("id", campaign).single(),
  ]);
  if (!scope.data || !["gm", "admin"].includes(profile.data?.role))
    throw Error("Accesso negato");
  return { db, isAdmin: profile.data?.role === "admin" };
}

export async function getExtras(
  campaign: string,
  sessionId: string | null,
): Promise<ExtraData> {
  const { db } = await authorize(campaign);
  const [extras, history, active] = await Promise.all([
    allRows((from, to) =>
      db
        .from("regia_extras")
        .select(extraColumns + ",notes")
        .eq("campaign_id", campaign)
        .order("name")
        .order("id")
        .range(from, to),
    ),
    allRows((from, to) =>
      db
        .from("regia_appearances")
        .select(
          "id,extra_id,party_id,party_name,session_id,session_title,shown_at,met",
        )
        .eq("campaign_id", campaign)
        .order("shown_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    sessionId
      ? db
          .from("sessions")
          .select("id,title,party_id,campaign_parties(name)")
          .eq("campaign_id", campaign)
          .eq("id", sessionId)
          .maybeSingle()
      : null,
  ]);
  const row = active?.data,
    group = row?.campaign_parties;
  return {
    extras: extras as unknown as ExtraData["extras"],
    history,
    session: row
      ? {
          id: row.id,
          title: row.title,
          party_id: row.party_id,
          party: (Array.isArray(group) ? group[0] : group)?.name ?? null,
        }
      : null,
  };
}

export async function addExtra(campaign: string, form: FormData) {
  const { db, isAdmin } = await authorize(campaign);
  const file = form.get("image");
  if (!(file instanceof File)) return { error: "Scegli un ritratto." };
  try {
    const row = await createExtra(
      db,
      campaign,
      String(form.get("name") ?? ""),
      String(form.get("city") ?? ""),
      String(form.get("venue") ?? "") || null,
      file,
      isAdmin,
    );
    return { id: row.id as string };
  } catch (e) {
    return {
      error:
        e instanceof ApiError ? e.message : "Errore durante il salvataggio.",
    };
  }
}

export async function editExtra(
  campaign: string,
  id: string,
  revision: number,
  notes: string,
  city: string,
  venue: string | null,
) {
  const { db, isAdmin } = await authorize(campaign);
  await checkVenue(db, campaign, city, venue, isAdmin);
  const { error, data } = await db
    .from("regia_extras")
    .update({ notes, city_id: city, venue_id: venue })
    .eq("campaign_id", campaign)
    .eq("id", id)
    .eq("revision", revision)
    .select("id")
    .single();
  return !error && !!data;
}

export async function promoteExtra(
  campaign: string,
  id: string,
  revision: number,
) {
  const { db } = await authorize(campaign);
  const { error, data } = await db.rpc("promote_regia_extra", {
    p_campaign: campaign,
    p_extra: id,
    p_revision: revision,
  });
  if (error?.code === "23505")
    return { error: "Esiste già un PNG con questo nome." };
  if (error || !data)
    return { error: "Promozione non riuscita. Aggiorna la scheda e riprova." };
  return { id: data as string };
}

export async function recordAppearance(
  campaign: string,
  session: string,
  extra: string,
) {
  const { db } = await authorize(campaign);
  const { error } = await db
    .from("regia_appearances")
    .insert({ campaign_id: campaign, session_id: session, extra_id: extra });
  return !error || error.code === "23505";
}

export async function setEncounter(campaign: string, id: string, met: boolean) {
  const { db } = await authorize(campaign);
  const { error, data } = await db
    .from("regia_appearances")
    .update({ met })
    .eq("campaign_id", campaign)
    .eq("id", id)
    .select("id")
    .single();
  return !error && !!data;
}
