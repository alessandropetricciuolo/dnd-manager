import { getDaggerheartCreationCatalog, listDaggerheartCharacters } from "@/app/campaigns/daggerheart-actions";
import { DaggerheartBuilder } from "@/components/daggerheart/builder";
import { DaggerheartManualForm } from "@/components/daggerheart/manual-form";
import { DaggerheartPageFrame } from "@/components/daggerheart/page-frame";

type Props = { params: Promise<{ id: string; characterId: string }> };

export default async function EditDaggerheartCharacterPage({ params }: Props) {
  const { id, characterId } = await params;
  // La scheda viene dall'elenco: si apre anche se al catalogo manca una voce usata, così si può correggere.
  const [context, list] = await Promise.all([getDaggerheartCreationCatalog(id), listDaggerheartCharacters(id)]);
  const character = list.success ? list.data.characters.find((c) => c.id === characterId) : undefined;
  const sheet = character?.sheet;
  const error = !context.success
    ? context.error
    : !list.success
      ? list.error
      : sheet
        ? undefined
        : "Personaggio non trovato o scheda non leggibile.";
  return (
    <DaggerheartPageFrame campaignId={id} title="Modifica personaggio" error={error}>
      {!context.success || !character || !sheet ? null : sheet.mode === "manual" ? (
        <DaggerheartManualForm
          key={character.updatedAt}
          campaignId={id}
          catalog={context.data.catalog}
          characterId={characterId}
          initial={sheet.manual}
          baseUpdatedAt={character.updatedAt}
        />
      ) : (
        <DaggerheartBuilder campaignId={id} catalog={context.data.catalog} characterId={characterId} initialChoices={sheet.guided} />
      )}
    </DaggerheartPageFrame>
  );
}
