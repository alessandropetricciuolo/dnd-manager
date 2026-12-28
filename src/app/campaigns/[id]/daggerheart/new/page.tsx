import { getDaggerheartCreationCatalog } from "@/app/campaigns/daggerheart-actions";
import { DaggerheartBuilder } from "@/components/daggerheart/builder";
import { DaggerheartManualForm } from "@/components/daggerheart/manual-form";
import { DaggerheartPageFrame } from "@/components/daggerheart/page-frame";

export default async function NewDaggerheartCharacterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const context = await getDaggerheartCreationCatalog(id);
  return (
    <DaggerheartPageFrame campaignId={id} title="Nuovo personaggio" error={context.success ? undefined : context.error}>
      {!context.success ? null : context.data.manualEntry ? (
        <DaggerheartManualForm campaignId={id} catalog={context.data.catalog} />
      ) : (
        <DaggerheartBuilder campaignId={id} catalog={context.data.catalog} />
      )}
    </DaggerheartPageFrame>
  );
}
