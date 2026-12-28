import { isDaggerheart } from "@/lib/game-system";
import { cn } from "@/lib/utils";

/** Badge di sistema di gioco: visibile solo per le campagne Daggerheart (D&D resta invariato). */
export function GameSystemBadge({
  gameSystemId,
  className,
}: {
  gameSystemId: string | null | undefined;
  className?: string;
}) {
  if (!isDaggerheart(gameSystemId)) return null;
  return (
    <span
      title="Sistema di gioco: Daggerheart"
      className={cn(
        "inline-flex items-center rounded-full border border-amber-500/60 bg-amber-950/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-200",
        className
      )}
    >
      Daggerheart
    </span>
  );
}
