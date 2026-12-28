import { notFound } from "next/navigation";
import { DaggerheartRegia } from "@/components/daggerheart/regia/regia-client";
import { DaggerheartSessionPicker } from "@/components/daggerheart/regia/session-picker";
import { isDaggerheart } from "@/lib/game-system";
import { getRequestAuthContext } from "@/utils/supabase/request-auth-context";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sessionId?: string; resume?: string }>;
};

export default async function DaggerheartRegiaPage({ params, searchParams }: Props) {
  const { id: campaignId } = await params;
  const { sessionId, resume } = await searchParams;
  const { supabase, user, profile } = await getRequestAuthContext();
  if (!user || (profile?.role !== "gm" && profile?.role !== "admin")) notFound();

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("name, game_system_id, type")
    .eq("id", campaignId)
    .maybeSingle();
  const row = campaign as { name: string; game_system_id?: string | null; type?: string | null } | null;
  if (!row || !isDaggerheart(row.game_system_id)) notFound();

  if (!sessionId) return <DaggerheartSessionPicker campaignId={campaignId} />;

  const { data: session } = await supabase
    .from("sessions")
    .select("title")
    .eq("id", sessionId)
    .eq("campaign_id", campaignId)
    .maybeSingle();
  if (!session) notFound();

  return (
    <DaggerheartRegia
      key={sessionId}
      campaignType={row.type === "long" || row.type === "quest" ? row.type : "oneshot"}
      campaignId={campaignId}
      sessionId={sessionId}
      resumeClose={Boolean(resume)}
      sessionLabel={(session as { title: string | null }).title || row.name}
    />
  );
}
