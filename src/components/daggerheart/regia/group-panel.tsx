"use client";

import Link from "next/link";
import { useState } from "react";
import type { DhScenePartyMember } from "@/app/campaigns/daggerheart-scene-actions";
import { Avviso, Contatore, Sezione } from "@/components/daggerheart/kit";
import type { SceneState } from "@/lib/daggerheart/scene";
import { DamageHelper } from "./damage-helper";
import { PresenceForm } from "./presence-form";
import type { Send } from "./use-scene";
import { Field, fieldClass } from "./ui";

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
    <Sezione
      titolo="Gruppo"
      className="space-y-3"
      azione={
        <button type="button" className="dh-btn" disabled={disabled} onClick={() => setEditingPresent(!editingPresent)}>
          Modifica presenti
        </button>
      }
    >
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
      <ul className="grid md:grid-cols-2">
        {members.map((member) => {
          const pc = state.pcs[member.id];
          if (!pc) return null;
          const { limits } = member;
          const step = (field: "hpMarked" | "stressMarked" | "armorMarked" | "hope") => (delta: number) =>
            send({ type: "pc", characterId: member.id, field, delta });
          return (
            <li key={member.id} className="min-w-0 space-y-3 border-b border-[#c89d49]/35 py-4 md:px-4 md:odd:pl-0 md:even:border-l md:even:pr-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="min-w-0 break-words font-serif text-lg font-bold">{member.name}</h3>
                <Link
                  href={`/campaigns/${campaignId}/daggerheart/${member.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center text-sm text-[#cdc5b4] underline underline-offset-2"
                >
                  Scheda
                </Link>
              </div>
              <Contatore label="PF segnati" value={pc.hpMarked} max={limits.hp} disabled={disabled} onMeno={() => step("hpMarked")(-1)} onPiu={() => step("hpMarked")(1)} />
              {/* Il + resta attivo a Stress pieno: lo Stress forzato costa un PF. */}
              <Contatore label="Stress segnati" value={pc.stressMarked} max={limits.stress} disabled={disabled} onMeno={() => step("stressMarked")(-1)} onPiu={() => step("stressMarked")(1)} />
              {pc.stressMarked >= limits.stress ? (
                <button type="button" className="dh-btn w-full" disabled={disabled || pc.hpMarked >= limits.hp} onClick={() => step("stressMarked")(1)}>
                  Altro Stress (segna 1 PF)
                </button>
              ) : null}
              <Contatore label="Armatura segnata" value={pc.armorMarked} max={limits.armor} disabled={disabled} onMeno={() => step("armorMarked")(-1)} onPiu={() => step("armorMarked")(1)} />
              <Contatore label="Speranza" value={pc.hope} max={limits.hope ?? 6} tono="speranza" disabled={disabled} onMeno={() => step("hope")(-1)} onPiu={() => step("hope")(1)} />
              {pc.stressMarked >= limits.stress ? <Avviso className="font-bold">Vulnerabile</Avviso> : null}
              {pc.hpMarked >= limits.hp ? (
                <p className="text-sm font-bold text-[#e05353]">Ultimo PF segnato: fai scegliere la mossa finale.</p>
              ) : null}
              {limits.unknown ? (
                <Avviso>Sulla scheda mancano: {limits.unknown.join(", ")}. Le caselle arrivano al massimo di regola.</Avviso>
              ) : null}
              {limits.noThresholds ? null : (
                <>
                  <p className="text-xs text-[#ada28d]">
                    Soglie: maggiore {limits.major}, grave {limits.severe}
                  </p>
                  <DamageHelper
                    major={limits.major}
                    severe={limits.severe}
                    armorFree={limits.armor - pc.armorMarked}
                    disabled={disabled}
                    onApply={(amount, useArmor) => send({ type: "damage", target: { pc: member.id }, amount, useArmor })}
                  />
                </>
              )}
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
    </Sezione>
  );
}
