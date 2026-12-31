import { useEffect, useState } from "react";
import type { SecretWhisperRow } from "@/app/campaigns/whisper-actions";
import { createSupabaseBrowserClient } from "@/utils/supabase/client";

export function useWhisperRead(
  messages: SecretWhisperRow[],
  campaignId: string,
  currentUserId: string,
  partnerId: string | undefined,
  onRead: (ids: string[]) => void,
) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (!visible || !partnerId) return;
    const ids = messages.filter(message =>
      message.campaign_id === campaignId && message.sender_id === partnerId &&
      message.receiver_id === currentUserId && !message.archived_at && message.read_at === null
    ).map(message => message.id);
    if (!ids.length) return;
    const supabase = createSupabaseBrowserClient();
    const commit = async () => {
      for (let offset = 0; offset < ids.length; offset += 50) {
        const batch = ids.slice(offset, offset + 50);
        const { error } = await supabase.from("secret_whispers")
          .update({ read_at: new Date().toISOString() }).eq("receiver_id", currentUserId)
          .eq("campaign_id", campaignId).is("read_at", null).in("id", batch);
        if (error) return;
        onRead(batch);
      }
    };
    void commit();
  }, [visible, partnerId, messages, currentUserId, campaignId, onRead]);
}
