"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { DhScenePartyMember } from "@/app/campaigns/daggerheart-scene-actions";
import { headingClass, panelClass } from "@/components/daggerheart/sheet";
import type { SceneState } from "@/lib/daggerheart/scene";
import { DamageHelper } from "./damage-helper";
import { PresenceForm } from "./presence-form";
import type { Send } from "./use-scene";
import { Field, fieldClass, Stepper } from "./ui";

export function GroupPanel({
  campaignId,
  state,
  party,
  disabled,
  send,
}: {
  campaignId: string;
  state: SceneState;
  party: DhScenePartyMember[];
  disabled: boolean;
  send: Send;
}) {
  const [editingPresent, setEditingPresent] = useState(false);
  const members = party.filter((p) => state.present.includes(p.id));

  return (
    <section className={`${panelClass} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={headingClass}>Gruppo</h2>
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => setEditingPresent(!editingPresent)}>
          Modifica presenti
        </Button>
      </div>
      {editingPresent ? (
        <PresenceForm
          title="Presenti"
          confirmLabel="Salva presenti"
          hint={() => "La Paura non cambia; chi esce conserva i suoi segni."}
          party={party}
          initial={state.present}
          disabled={disabled}
          onConfirm={(present) => {
            send({ type: "setPresent", present });
            setEditingPresent(false);
          }}
          onCancel={() => setEditingPresent(false)}
        />
      ) : null}
      <ul className="grid gap-3 xl:grid-cols-2">
        {members.map((member) => {
          const pc = state.pcs[member.id];
          if (!pc) return null;
          const { limits } = member;
          const step = (field: "hpMarked" | "stressMarked" | "armorMarked" | "hope") => (delta: number) =>
            send({ type: "pc", characterId: member.id, field, delta });
          return (
            <li key={member.id} className="space-y-2 rounded-lg border border-barber-gold/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <strong>{member.name}</strong>
                <Link
                  href={`/campaigns/${campaignId}/daggerheart/${member.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline"
                >
                  Scheda
                </Link>
              </div>
              <Stepper label="PF segnati" value={pc.hpMarked} max={limits.hp} disabled={disabled} onChange={step("hpMarked")} />
              {/* Il + resta attivo a Stress pieno: lo Stress forzato costa un PF. */}
              <Stepper label="Stress segnati" value={pc.stressMarked} max={limits.stress} disabled={disabled} onChange={step("stressMarked")} />
              {pc.stressMarked >= limits.stress ? (
                <Button size="sm" variant="ghost" disabled={disabled || pc.hpMarked >= limits.hp} onClick={() => step("stressMarked")(1)}>
                  Altro Stress (segna 1 PF)
                </Button>
              ) : null}
              <Stepper label="Armatura segnata" value={pc.armorMarked} max={limits.armor} disabled={disabled} onChange={step("armorMarked")} />
              <Stepper label="Speranza" value={pc.hope} max={6} disabled={disabled} onChange={step("hope")} />
              {pc.stressMarked >= limits.stress ? <p className="text-sm font-bold text-amber-200">Vulnerabile</p> : null}
              {pc.hpMarked >= limits.hp ? (
                <p className="text-sm font-bold text-red-300">Ultimo PF segnato: fai scegliere la mossa finale.</p>
              ) : null}
              <p className="text-xs text-barber-paper/60">
                Soglie: maggiore {limits.major}, grave {limits.severe}
              </p>
              <DamageHelper
                major={limits.major}
                severe={limits.severe}
                armorFree={limits.armor - pc.armorMarked}
                disabled={disabled}
                onApply={(amount, useArmor) => send({ type: "damage", target: { pc: member.id }, amount, useArmor })}
              />
              <Field label="Note sul personaggio (visibili al giocatore)">
                <textarea
                  key={pc.notes}
                  defaultValue={pc.notes}
                  rows={2}
                  maxLength={2000}
                  disabled={disabled}
                  className={fieldClass}
                  onBlur={(e) => {
                    const notes = e.target.value;
                    if (notes !== pc.notes) send({ type: "pc.notes", characterId: member.id, notes });
                  }}
                />
              </Field>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
