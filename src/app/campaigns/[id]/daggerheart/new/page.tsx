import { getDaggerheartCreationCatalog } from "@/app/campaigns/daggerheart-actions";
import { DaggerheartBuilder } from "@/components/daggerheart/builder";
import { DaggerheartPageFrame } from "@/components/daggerheart/page-frame";

export default async function NewDaggerheartCharacterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const catalog = await getDaggerheartCreationCatalog(id);
  return (
    <DaggerheartPageFrame campaignId={id} title="Nuovo personaggio" error={catalog.success ? undefined : catalog.error}>
      {catalog.success ? <DaggerheartBuilder campaignId={id} catalog={catalog.data} /> : null}
    </DaggerheartPageFrame>
  );
}
