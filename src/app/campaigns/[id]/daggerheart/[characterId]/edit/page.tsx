import { getDaggerheartCreationCatalog, listDaggerheartCharacters } from "@/app/campaigns/daggerheart-actions";
import { DaggerheartBuilder } from "@/components/daggerheart/builder";
import { DaggerheartPageFrame } from "@/components/daggerheart/page-frame";

type Props = { params: Promise<{ id: string; characterId: string }> };

export default async function EditDaggerheartCharacterPage({ params }: Props) {
  const { id, characterId } = await params;
  // Le scelte vengono dall'elenco: si aprono anche se al catalogo manca una voce usata, così si può correggere.
  const [catalog, list] = await Promise.all([getDaggerheartCreationCatalog(id), listDaggerheartCharacters(id)]);
  const choices = list.success ? list.data.characters.find((c) => c.id === characterId)?.sheet?.choices : undefined;
  const error = !catalog.success
    ? catalog.error
    : !list.success
      ? list.error
      : choices
        ? undefined
        : "Personaggio non trovato o scheda non leggibile.";
  return (
    <DaggerheartPageFrame campaignId={id} title="Modifica personaggio" error={error}>
      {catalog.success && choices ? (
        <DaggerheartBuilder campaignId={id} catalog={catalog.data} characterId={characterId} initialChoices={choices} />
      ) : null}
    </DaggerheartPageFrame>
  );
}
