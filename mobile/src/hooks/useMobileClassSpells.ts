import { supabase } from "../api/supabase";
import { useClassSpells } from "./useClassSpells";

async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("auth_required");
  return { Authorization: `Bearer ${data.session.access_token}` };
}

export function useMobileClassSpells(classLabel: string | null, enabled: boolean) {
  return useClassSpells(classLabel, enabled, authHeaders);
}
