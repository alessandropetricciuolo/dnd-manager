"use client";

import { useState } from "react";
import { adversaryHp, type Adversary } from "@/lib/daggerheart/scene";
import { checkClass } from "./ui";

/** Dato il danno, propone i PF da segnare; applica solo dopo conferma. */
export function DamageHelper({
  major,
  severe,
  role,
  hpMax = 1,
  armorFree,
  disabled,
  onApply,
}: {
  major: number | null;
  severe: number | null;
  /** Avversari: i Seguaci cadono con qualsiasi danno. */
  role?: Adversary["role"];
  hpMax?: number;
  /** Caselle Armatura libere; assente per gli avversari. */
  armorFree?: number;
  disabled: boolean;
  onApply: (amount: number, useArmor: boolean) => void;
}) {
  const [amount, setAmount] = useState("");
  const [armor, setArmor] = useState(false);
  const value = Number(amount);
  const valid = amount.trim() !== "" && Number.isInteger(value) && value > 0 && value <= 999;
  const base = valid ? adversaryHp(value, { major, severe, role, hpMax }) : 0;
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
          className="dh-campo w-24"
          disabled={disabled}
        />
        {armorFree !== undefined ? (
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" className={checkClass} checked={armor} onChange={(e) => setArmor(e.target.checked)} disabled={disabled || armorFree <= 0} />
            Usa Armatura
          </label>
        ) : null}
        <button
          type="button"
          className="dh-btn"
          disabled={disabled || !valid}
          onClick={() => {
            onApply(value, armored);
            setAmount("");
            setArmor(false);
          }}
        >
          Conferma danno
        </button>
      </div>
      {valid ? (
        <p className="text-sm text-[#f1d899]" role="status">
          Segna {hp} PF{armored ? " e 1 Armatura" : ""}.
        </p>
      ) : null}
    </div>
  );
}
