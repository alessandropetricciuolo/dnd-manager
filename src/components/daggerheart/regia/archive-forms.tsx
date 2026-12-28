"use client";

import { useState } from "react";
import type { AdversaryTemplate, ArchiveData, ArchiveKind, CounterTemplate, EnvironmentTemplate } from "@/lib/daggerheart/archive";
import { ADVERSARY_ROLES, ENVIRONMENT_TYPES, FEATURE_TYPES, type Feature } from "@/lib/daggerheart/templates";
import { Field, fieldClass } from "./ui";

const FEATURE: Feature = { name: "", type: "action", cost: "", trigger: "", text: "" };
const COUNTER: CounterTemplate = { title: "", max: 4, kind: "consequence", trigger: "", advance: "", effect: "" };

/** `""`: campo vuoto. */
const optionalNumber = (value: FormDataEntryValue | null) => (value === null || value === "" ? null : Number(value));

type Row<T> = T & { key: string };
const withKey = <T,>(item: T): Row<T> => ({ ...item, key: crypto.randomUUID() });

function useRows<T>(initial: T[]) {
  const [rows, setRows] = useState<Row<T>[]>(() => initial.map(withKey));
  return {
    rows,
    add: (item: T) => setRows((list) => [...list, withKey(item)]),
    change: (key: string, patch: Partial<T>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r))),
    remove: (key: string) => setRows((list) => list.filter((r) => r.key !== key)),
    values: () => rows.map(({ key: _key, ...item }) => item as unknown as T),
  };
}

function TextInput({ label, value, onChange, required }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  return (
    <Field label={label}>
      <input value={value} required={required} maxLength={300} onChange={(e) => onChange(e.target.value)} className={fieldClass} />
    </Field>
  );
}

function FeatureRows({ list }: { list: ReturnType<typeof useRows<Feature>> }) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-bold">Capacità, azioni e reazioni</legend>
      {list.rows.map((f) => (
        <div key={f.key} className="space-y-2 border-t border-[#c89d49]/35 pt-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <TextInput label="Nome della capacità" value={f.name} required onChange={(name) => list.change(f.key, { name })} />
            <Field label="Tipo">
              <select value={f.type} onChange={(e) => list.change(f.key, { type: e.target.value as Feature["type"] })} className={fieldClass}>
                {Object.entries(FEATURE_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </Field>
            <TextInput label="Costo" value={f.cost} onChange={(cost) => list.change(f.key, { cost })} />
            <TextInput label="Innesco" value={f.trigger} onChange={(trigger) => list.change(f.key, { trigger })} />
          </div>
          <Field label="Effetto">
            <textarea rows={2} maxLength={1000} value={f.text} onChange={(e) => list.change(f.key, { text: e.target.value })} className={fieldClass} />
          </Field>
          <button type="button" className="dh-btn dh-btn-quieto" onClick={() => list.remove(f.key)}>Togli la capacità</button>
        </div>
      ))}
      <button type="button" className="dh-btn" disabled={list.rows.length >= 12} onClick={() => list.add(FEATURE)}>Aggiungi capacità</button>
    </fieldset>
  );
}

function CounterRows({ list }: { list: ReturnType<typeof useRows<CounterTemplate>> }) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-bold">Conti</legend>
      {list.rows.map((c) => (
        <div key={c.key} className="space-y-2 border-t border-[#c89d49]/35 pt-2">
          <div className="grid gap-2 sm:grid-cols-3">
            <TextInput label="Titolo del conto" value={c.title} required onChange={(title) => list.change(c.key, { title })} />
            <Field label="Valore iniziale">
              <input type="number" required min={1} max={100} value={c.max || ""} onChange={(e) => list.change(c.key, { max: Number(e.target.value) })} className={fieldClass} />
            </Field>
            <Field label="Tipo">
              <select value={c.kind} onChange={(e) => list.change(c.key, { kind: e.target.value as CounterTemplate["kind"] })} className={fieldClass}>
                <option value="progress">Progresso</option>
                <option value="consequence">Conseguenza</option>
              </select>
            </Field>
            <TextInput label="Innesco" value={c.trigger} onChange={(trigger) => list.change(c.key, { trigger })} />
            <TextInput label="Come avanza" value={c.advance} onChange={(advance) => list.change(c.key, { advance })} />
            <TextInput label="Effetto finale" value={c.effect} onChange={(effect) => list.change(c.key, { effect })} />
          </div>
          <button type="button" className="dh-btn dh-btn-quieto" onClick={() => list.remove(c.key)}>Togli il conto</button>
        </div>
      ))}
      <button type="button" className="dh-btn" disabled={list.rows.length >= 10} onClick={() => list.add(COUNTER)}>Aggiungi conto</button>
    </fieldset>
  );
}

function RankField({ value }: { value?: number }) {
  return (
    <Field label="Rango">
      <select name="rank" defaultValue={value ?? 1} className={fieldClass}>
        {[1, 2, 3, 4].map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
    </Field>
  );
}

function Line({ name, label, value }: { name: string; label: string; value?: string }) {
  return (
    <Field label={label}>
      <input name={name} maxLength={300} defaultValue={value} className={fieldClass} />
    </Field>
  );
}

function Area({ name, label, value }: { name: string; label: string; value?: string }) {
  return (
    <Field label={label}>
      <textarea name={name} rows={2} maxLength={2000} defaultValue={value} className={fieldClass} />
    </Field>
  );
}

function Num({ name, label, value, min, max, required }: { name: string; label: string; value: number | null; min: number; max: number; required?: boolean }) {
  return (
    <Field label={label}>
      <input name={name} type="number" min={min} max={max} required={required} defaultValue={value ?? ""} className={fieldClass} />
    </Field>
  );
}

function AdversaryFields({ entry }: { entry?: AdversaryTemplate }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <RankField value={entry?.rank} />
        <Field label="Ruolo">
          <select name="role" defaultValue={entry?.role ?? "base"} className={fieldClass}>
            <option value="">Senza ruolo</option>
            {Object.entries(ADVERSARY_ROLES).map(([value, role]) => (
              <option key={value} value={value}>{role.label}</option>
            ))}
          </select>
        </Field>
        <Num name="difficulty" label="Difficoltà" min={0} max={100} required value={entry?.difficulty ?? 10} />
        <Num name="hpMax" label="PF" min={1} max={100} required value={entry?.hpMax ?? 3} />
        <Num name="stressMax" label="Stress" min={0} max={100} required value={entry?.stressMax ?? 2} />
        <Num name="major" label="Soglia maggiore" min={0} max={999} value={entry ? entry.major : 5} />
        <Num name="severe" label="Soglia grave" min={0} max={999} value={entry ? entry.severe : 10} />
      </div>
      <p className="text-xs text-[#ada28d]">Lascia vuote le soglie che non ha.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        <Line name="attack" label="Attacco" value={entry?.attack} />
        <Line name="range" label="Portata" value={entry?.range} />
        <Line name="damage" label="Danno" value={entry?.damage} />
      </div>
      <Line name="experiences" label="Esperienze" value={entry?.experiences} />
      <Line name="motives" label="Motivazioni e tattiche" value={entry?.motives} />
    </>
  );
}

function EnvironmentFields({ entry }: { entry?: EnvironmentTemplate }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <RankField value={entry?.rank} />
        <Field label="Tipo di ambiente">
          <select name="envType" defaultValue={entry?.envType ?? ""} className={fieldClass}>
            <option value="">Non indicato</option>
            {Object.entries(ENVIRONMENT_TYPES).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <Num name="difficulty" label="Difficoltà (vuota se speciale)" min={0} max={100} value={entry ? entry.difficulty : 12} />
      </div>
      <Area name="impulses" label="Impulsi" value={entry?.impulses} />
      <Area name="threats" label="Minacce" value={entry?.threats} />
      <Area name="adversaries" label="Possibili avversari" value={entry?.adversaries} />
    </>
  );
}

export function ArchiveForm<K extends ArchiveKind>({
  kind,
  entry,
  busy,
  onSave,
  onCancel,
}: {
  kind: K;
  entry?: ArchiveData[K];
  busy: boolean;
  onSave: (data: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const features = useRows<Feature>(entry?.features ?? []);
  const counters = useRows<CounterTemplate>((entry as EnvironmentTemplate | undefined)?.counters ?? []);
  return (
    <form
      className="space-y-3 border-l-[3px] border-[#c89d49] bg-[#1c1815] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const data: Record<string, unknown> = Object.fromEntries(form);
        data.rank = Number(data.rank);
        for (const name of ["difficulty", "major", "severe", "hpMax", "stressMax"]) {
          if (form.has(name)) data[name] = optionalNumber(form.get(name));
        }
        data.features = features.values();
        if (kind === "environment") data.counters = counters.values();
        onSave(data);
      }}
    >
      <Field label="Nome">
        <input name="name" required maxLength={120} defaultValue={entry?.name} className={fieldClass} />
      </Field>
      {kind === "adversary" ? (
        <AdversaryFields entry={entry as AdversaryTemplate | undefined} />
      ) : (
        <EnvironmentFields entry={entry as EnvironmentTemplate | undefined} />
      )}
      <FeatureRows list={features} />
      {kind === "environment" ? <CounterRows list={counters} /> : null}
      <Area name="notes" label="Note" value={entry?.notes} />
      <div className="flex gap-2">
        <button type="submit" className="dh-btn dh-btn-primario" disabled={busy}>Salva in archivio</button>
        <button type="button" className="dh-btn dh-btn-quieto" onClick={onCancel}>Lascia stare</button>
      </div>
    </form>
  );
}
