"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { damageToHp } from "@/lib/daggerheart/scene";
import { fieldClass } from "./ui";

/** Dato il danno, propone i PF da segnare; applica solo dopo conferma. */
export function DamageHelper({
  major,
  severe,
  armorFree,
  disabled,
  onApply,
}: {
  major: number;
  severe: number;
  /** Caselle Armatura libere; assente per gli avversari. */
  armorFree?: number;
  disabled: boolean;
  onApply: (amount: number, useArmor: boolean) => void;
}) {
  const [amount, setAmount] = useState("");
  const [armor, setArmor] = useState(false);
  const value = Number(amount);
  const valid = amount.trim() !== "" && Number.isInteger(value) && value > 0 && value <= 999;
  const base = valid ? damageToHp(value, major, severe) : 0;
  const armored = armor && base > 0 && (armorFree ?? 0) > 0;
  const hp = armored ? base - 1 : base;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Danno"
          aria-label="Danno ricevuto"
          className={`${fieldClass} !w-24`}
          disabled={disabled}
        />
        {armorFree !== undefined ? (
          <label className="flex items-center gap-1 text-xs">
            <input type="checkbox" checked={armor} onChange={(e) => setArmor(e.target.checked)} disabled={disabled || armorFree <= 0} />
            Usa Armatura
          </label>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={disabled || !valid}
          onClick={() => {
            onApply(value, armored);
            setAmount("");
            setArmor(false);
          }}
        >
          Conferma danno
        </Button>
      </div>
      {valid ? (
        <p className="text-xs text-amber-200" role="status">
          Segna {hp} PF{armored ? " e 1 Armatura" : ""}.
        </p>
      ) : null}
    </div>
  );
}
