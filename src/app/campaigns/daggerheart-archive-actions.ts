"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { parseArchiveInput, type ArchiveEntry, type ArchiveKind } from "@/lib/daggerheart/archive";
import { isDaggerheart } from "@/lib/game-system";
import { createSupabaseAdminClient } from "@/utils/supabase/admin";
import { getRequestAuthContext } from "@/utils/supabase/request-auth-context";

type Result<T> = { success: true; data: T } | { success: false; error: string };

const FAILED = "Operazione sull'archivio non riuscita. Riprova.";

function failure(context: string, error: unknown): { success: false; error: string } {
  console.error(`[${context}]`, error);
  return { success: false, error: FAILED };
}

/** GM/Admin da una campagna Daggerheart. L'archivio è comune; la service role si usa solo dopo il controllo. */
async function requireArchive(campaignId: string) {
  const { supabase, user, profile } = await getRequestAuthContext();
  if (!user) return { error: "Non autenticato." } as const;
  if (profile?.role !== "gm" && profile?.role !== "admin") return { error: "Solo il Master può usare l'archivio." } as const;
  const { data } = await supabase.from("campaigns").select("game_system_id").eq("id", campaignId).maybeSingle();
  if (!isDaggerheart((data as { game_system_id?: string | null } | null)?.game_system_id)) {
    return { error: "Questa campagna non usa Daggerheart." } as const;
  }
  // `any`: `dh_archive_entries` non è nei tipi generati del database.
  const db = createSupabaseAdminClient() as unknown as SupabaseClient<any, any, any>;
  return { db, userId: user.id } as const;
}

/** Le voci non più leggibili si saltano. */
export async function listDhArchive(campaignId: string): Promise<Result<ArchiveEntry[]>> {
  try {
    const auth = await requireArchive(campaignId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const { data, error } = await auth.db.from("dh_archive_entries").select("id, kind, data").order("name");
    if (error) return failure("listDhArchive", error);
    const entries = (data ?? []).flatMap((row) => {
      const parsed = parseArchiveInput(row.kind as ArchiveKind, row.data);
      return parsed.ok ? [{ id: row.id, kind: row.kind, data: parsed.data } as ArchiveEntry] : [];
    });
    return { success: true, data: entries };
  } catch (error) {
    return failure("listDhArchive", error);
  }
}

/** Senza `id` crea una voce; con `id` la riscrive. Le copie già in scena non cambiano. */
export async function saveDhArchiveEntry(
  campaignId: string,
  kind: ArchiveKind,
  input: unknown,
  id?: string
): Promise<Result<null>> {
  try {
    const auth = await requireArchive(campaignId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const parsed = parseArchiveInput(kind, input);
    if (!parsed.ok) return { success: false, error: parsed.error };
    const values = { name: parsed.data.name, data: parsed.data, updated_at: new Date().toISOString() };
    const table = auth.db.from("dh_archive_entries");
    const { data, error } = id
      ? await table.update(values).eq("id", id).eq("kind", kind).select("id")
      : await table.insert({ ...values, kind, created_by: auth.userId }).select("id");
    if (error) return failure("saveDhArchiveEntry", error);
    if (!data?.length) return { success: false, error: "Voce non trovata: forse è stata eliminata." };
    return { success: true, data: null };
  } catch (error) {
    return failure("saveDhArchiveEntry", error);
  }
}

export async function deleteDhArchiveEntry(campaignId: string, id: string): Promise<Result<null>> {
  try {
    const auth = await requireArchive(campaignId);
    if ("error" in auth) return { success: false, error: auth.error! };
    const { error } = await auth.db.from("dh_archive_entries").delete().eq("id", id);
    if (error) return failure("deleteDhArchiveEntry", error);
    return { success: true, data: null };
  } catch (error) {
    return failure("deleteDhArchiveEntry", error);
  }
}
