import { Button } from "@/components/ui/button";

export const fieldClass =
  "w-full rounded-md border border-barber-gold/30 bg-barber-dark px-3 py-2 text-sm text-barber-paper disabled:opacity-50";

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-xs text-barber-paper/70">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Valore con −/+ abbastanza grandi per il tocco. */
export function Stepper({
  label,
  value,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  disabled: boolean;
  onChange: (delta: 1 | -1) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-barber-gold/20 px-2 py-1">
      <span className="text-xs uppercase tracking-wide text-barber-paper/60">{label}</span>
      <span className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={disabled || value <= 0} onClick={() => onChange(-1)} aria-label={`${label}: meno uno`}>
          −
        </Button>
        <strong className="min-w-[3.5rem] text-center tabular-nums">
          {value}/{max}
        </strong>
        <Button variant="outline" size="sm" disabled={disabled || value >= max} onClick={() => onChange(1)} aria-label={`${label}: più uno`}>
          +
        </Button>
      </span>
    </div>
  );
}
