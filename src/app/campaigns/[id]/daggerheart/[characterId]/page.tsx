import { notFound } from "next/navigation";
import { getDaggerheartSheet } from "@/app/campaigns/daggerheart-actions";
import { DaggerheartPageFrame } from "@/components/daggerheart/page-frame";
import { DaggerheartSheetView } from "@/components/daggerheart/sheet";

type Props = { params: Promise<{ id: string; characterId: string }> };

export default async function DaggerheartSheetPage({ params }: Props) {
  const { id, characterId } = await params;
  // L'azione verifica i diritti: GM/Admin o giocatore assegnato.
  const sheet = await getDaggerheartSheet(characterId);
  if (sheet.success && sheet.data.campaignId !== id) notFound();
  return (
    <DaggerheartPageFrame campaignId={id} error={sheet.success ? undefined : sheet.error}>
      {sheet.success ? <DaggerheartSheetView sheet={sheet.data} /> : null}
    </DaggerheartPageFrame>
  );
}
