"use client";

import { useState } from "react";
import { useRouter } from "nextjs-toploader/app";
import { toast } from "sonner";
import { concludeCampaign } from "@/app/campaigns/actions";
import { Button } from "@/components/ui/button";

export function ConcludeCampaignButton({ id, name, isLong }: { id: string; name: string; isLong: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const label = isLong ? "Concludi campagna" : "Concludi Quest";

  async function conclude() {
    const effect = isLong
      ? "Le schede resteranno consultabili in sola lettura nell’archivio personale."
      : "I PG torneranno disponibili e tutti i Whisper della Quest saranno eliminati.";
    if (!confirm(`Concludere «${name}»? Le prenotazioni si chiuderanno. ${effect}`)) return;
    setPending(true);
    try {
      const result = await concludeCampaign(id);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return <Button variant="outline" size="sm" onClick={conclude} disabled={pending}>{label}</Button>;
}
