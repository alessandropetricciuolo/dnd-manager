"use client";

import { useCallback, useEffect, useState } from "react";
import { deleteDhArchiveEntry, listDhArchive, saveDhArchiveEntry } from "@/app/campaigns/daggerheart-archive-actions";
import { Avviso, Sezione } from "@/components/daggerheart/kit";
import { adversaryAddFromArchive, environmentSetFromArchive, type ArchiveEntry, type ArchiveKind } from "@/lib/daggerheart/archive";
import { ADVERSARY_ROLES, ENVIRONMENT_TYPES } from "@/lib/daggerheart/templates";
import { ArchiveForm } from "./archive-forms";
import type { Send } from "./use-scene";

const GROUPS: { kind: ArchiveKind; title: string; create: string; add: string }[] = [
  { kind: "adversary", title: "Avversari", create: "Nuovo in archivio", add: "Aggiungi alla scena" },
  { kind: "environment", title: "Ambienti", create: "Nuovo ambiente", add: "Attiva nella scena" },
];

const describe = (entry: ArchiveEntry) =>
  [
    entry.kind === "adversary"
      ? entry.data.role && ADVERSARY_ROLES[entry.data.role].label
      : entry.data.envType && ENVIRONMENT_TYPES[entry.data.envType],
    `rango ${entry.data.rank}`,
    `difficoltà ${entry.data.difficulty ?? "speciale"}`,
  ]
    .filter(Boolean)
    .join(" · ");

/** Archivio del GM, comune a sessioni e campagne. In scena va sempre una copia. */
export function ArchivePanel({ campaignId, canAdd, send }: { campaignId: string; canAdd: boolean; send: Send }) {
  const [entries, setEntries] = useState<ArchiveEntry[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Voce in modifica, o il tipo di quella nuova. */
  const [editing, setEditing] = useState<ArchiveEntry | ArchiveKind | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await listDhArchive(campaignId);
      if (result.success) setEntries(result.data);
      else setError(result.error);
    } catch {
      setError("Connessione interrotta: archivio non aggiornato.");
    }
  }, [campaignId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(run: () => Promise<{ success: true } | { success: false; error: string }>) {
    setBusy(true);
    setError("");
    try {
      const result = await run();
      if (!result.success) return setError(result.error);
      setEditing(null);
      await load();
    } catch {
      setError("Connessione interrotta: modifica non salvata.");
    } finally {
      setBusy(false);
    }
  }

  const add = (entry: ArchiveEntry) =>
    send(
      entry.kind === "adversary"
        ? adversaryAddFromArchive(entry.data, crypto.randomUUID())
        : environmentSetFromArchive(entry.data, crypto.randomUUID(), () => crypto.randomUUID())
    );

  const editingKind = typeof editing === "string" ? editing : editing?.kind;

  return (
    <Sezione titolo="Archivio del GM" className="space-y-3">
      {error ? <Avviso role="alert">{error}</Avviso> : null}
      {editing && editingKind ? (
        <ArchiveForm
          key={typeof editing === "string" ? editing : editing.id}
          kind={editingKind}
          entry={typeof editing === "string" ? undefined : editing.data}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSave={(data) =>
            void change(() => saveDhArchiveEntry(campaignId, editingKind, data, typeof editing === "string" ? undefined : editing.id))
          }
        />
      ) : null}
      {entries === null && !error ? <p role="status" className="text-sm">Caricamento dell&apos;archivio…</p> : null}
      <div className="grid items-start gap-6 md:grid-cols-2">
        {GROUPS.map((group) => {
          const list = entries?.filter((entry) => entry.kind === group.kind) ?? [];
          return (
            <div key={group.kind} className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-bold">{group.title}</h3>
                <button type="button" className="dh-btn" disabled={busy} onClick={() => setEditing(group.kind)}>
                  {group.create}
                </button>
              </div>
              {entries && list.length === 0 ? <p className="text-sm text-[#ada28d]">Nessuna voce.</p> : null}
              <ul className="divide-y divide-[#c89d49]/35">
                {list.map((entry) => (
                  <li key={entry.id} className="space-y-2 break-words py-3">
                    <div>
                      <strong>{entry.data.name}</strong>
                      <p className="text-xs text-[#ada28d]">{describe(entry)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="dh-btn" disabled={!canAdd} onClick={() => add(entry)}>
                        {group.add}
                      </button>
                      <button type="button" className="dh-btn dh-btn-quieto" disabled={busy} onClick={() => setEditing(entry)}>
                        Modifica
                      </button>
                      <button
                        type="button"
                        className="dh-btn dh-btn-quieto"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Eliminare «${entry.data.name}» dall'archivio? Le copie in scena restano.`)) {
                            void change(() => deleteDhArchiveEntry(campaignId, entry.id));
                          }
                        }}
                      >
                        Elimina
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </Sezione>
  );
}
