"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ALL_ABILITY_KEYS, ALL_CHARACTER_SKILLS, QUICK_WEAPONS_5E,
  buildCalculatedWeaponRow, computeProficiencyBonus,
} from "@/lib/character-rules-calc";
import type {
  CharacterAbilityKey, CharacterSheetV1, CharacterSheetSpell, CharacterSheetPersonality,
} from "@/lib/character-sheet";
import type { GmDefinedFeatureInput } from "@/lib/character-sheet-mutations";
import { applySheetCheckUpdate, parseOptionalFiniteNumber } from "@/lib/long-sheet-editor-model";
import { updateCharacterDraftField } from "@/lib/character-draft-fields-model";
import { classSpellAccess, isArcanum } from "../../../mobile/src/lib/character-spells";
import { SpellPicker } from "./spell-picker";

const ABILITY_LABELS: Record<CharacterAbilityKey, string> = {
  str: "Forza", dex: "Destrezza", con: "Costituzione", int: "Intelligenza", wis: "Saggezza", cha: "Carisma",
};
const LISTS = [
  ["inventory", "Inventario"], ["attunements", "Sintonizzazioni (max 3)"],
  ["languages", "Lingue"], ["armorProficiencies", "Competenze armature"],
  ["weaponProficiencies", "Competenze armi"], ["toolProficiencies", "Competenze strumenti"],
  ["proficiencies", "Altre competenze"],
] as const;
const fieldClass = "border-barber-gold/30 bg-barber-dark/80 text-barber-paper";
const selectClass = "h-10 w-full rounded-md border border-barber-gold/30 bg-barber-dark px-3 text-sm text-barber-paper";
const signed = (n: number | undefined) => n === undefined ? "—" : n >= 0 ? "+" + n : String(n);

function Section({ title, summary, children }: {
  title: string; summary: string; children: ReactNode;
}) {
  return (
    <details className="group rounded-lg border border-barber-gold/25 bg-black/15">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-cinzel text-base text-barber-gold">{title}</span>
          <span className="block text-xs text-barber-paper/65">{summary}</span>
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-barber-gold transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-barber-gold/15 p-4">{children}</div>
    </details>
  );
}

function TextField({ label, value, onChange, disabled, multiline = false }: {
  label: string; value: string; onChange: (v: string) => void; disabled?: boolean; multiline?: boolean;
}) {
  return <label className="block space-y-1.5">
    <span className="text-xs text-barber-paper/80">{label}</span>
    {multiline
      ? <Textarea className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} rows={3} />
      : <Input className={fieldClass} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />}
  </label>;
}

function ListField({ label, value, onChange, disabled }: {
  label: string; value?: string[]; onChange: (v: string[] | undefined) => void; disabled?: boolean;
}) {
  const serialized = (value ?? []).join("\n");
  const [draft, setDraft] = useState(serialized);
  const lastEmitted = useRef(serialized);
  useEffect(() => {
    if (serialized !== lastEmitted.current) {
      lastEmitted.current = serialized;
      setDraft(serialized);
    }
  }, [serialized]);
  return <TextField label={label + " · una voce per riga"} value={draft} disabled={disabled} multiline onChange={(raw) => {
    setDraft(raw);
    const list = raw.split(/\r?\n/).map((v) => v.trim()).filter(Boolean);
    lastEmitted.current = list.join("\n");
    onChange(list.length ? list : undefined);
  }} />;
}

export function CharacterDraftFields({
  sheet, onChange, disabled = false, trackedFeatures, onTrackedFeaturesChange,
}: {
  sheet: CharacterSheetV1;
  onChange: (sheet: CharacterSheetV1) => void;
  disabled?: boolean;
  trackedFeatures?: GmDefinedFeatureInput[];
  onTrackedFeaturesChange?: (features: GmDefinedFeatureInput[]) => void;
}) {
  const level = Math.max(1, Math.min(20, sheet.level ?? 1));
  const pb = sheet.proficiencyBonus ?? computeProficiencyBonus(level);
  const spellAccess = classSpellAccess(sheet.classLabel ?? "", level, sheet.classSubclass ?? "");
  const [weaponId, setWeaponId] = useState(QUICK_WEAPONS_5E[4]!.id);
  const [weaponProf, setWeaponProf] = useState(true);
  const [weaponMagic, setWeaponMagic] = useState("0");

  function update<K extends keyof CharacterSheetV1>(key: K, value: CharacterSheetV1[K] | undefined) {
    onChange(updateCharacterDraftField(sheet, key, value));
  }
  function abilityScore(key: CharacterAbilityKey, raw: string) {
    const abilities = { ...(sheet.abilities ?? {}) };
    const number = parseOptionalFiniteNumber(raw);
    if (number === undefined) delete abilities[key];
    else abilities[key] = Math.trunc(number);
    const next = { ...sheet, abilities };
    if (number === undefined && next.abilityMods) {
      next.abilityMods = { ...next.abilityMods };
      delete next.abilityMods[key];
    }
    onChange(updateCharacterDraftField(next, "abilities", abilities));
  }
  function checkUpdate(group: "savingThrows" | "skills", key: string, ability: CharacterAbilityKey,
    field: "proficient" | "expertise" | "bonusExtra", raw: string | boolean) {
    const mod = sheet.abilityMods?.[ability] ?? 0;
    if (group === "savingThrows") {
      const updated = applySheetCheckUpdate(sheet.savingThrows, key as CharacterAbilityKey, field, raw, mod, pb);
      update("savingThrows", updated);
    } else {
      const updated = applySheetCheckUpdate(sheet.skills, key as (typeof ALL_CHARACTER_SKILLS)[number]["key"], field, raw, mod, pb);
      update("skills", updated);
    }
  }
  function spellUpdate(index: number, patch: Partial<CharacterSheetSpell>) {
    update("spells", (sheet.spells ?? []).map((s, i) => i === index ? { ...s, ...patch } : s));
  }
  function personalityUpdate(key: keyof CharacterSheetPersonality, value: string) {
    update("personality", { ...sheet.personality, [key]: value });
  }
  function addWeapon() {
    const preset = QUICK_WEAPONS_5E.find((w) => w.id === weaponId);
    if (!preset) return;
    const row = buildCalculatedWeaponRow({
      ...preset, proficient: weaponProf, magicBonus: Number(weaponMagic),
      abilityMods: sheet.abilityMods, proficiencyBonus: pb,
    });
    update("weaponRows", [...(sheet.weaponRows ?? []), row]);
  }
  const scoreSummary = ALL_ABILITY_KEYS.map((key) =>
    ABILITY_LABELS[key].slice(0, 3).toUpperCase() + " " + (sheet.abilities?.[key] ?? "—")
  ).join(" · ");
  const skills = Object.values(sheet.skills ?? {}).filter((c) => c?.proficient || c?.expertise).length;
  const spells = sheet.spells?.length ?? 0;
  return <fieldset disabled={disabled} className="min-w-0 space-y-3">
    <Section title="Caratteristiche e tiri salvezza" summary={scoreSummary + " · Competenza " + signed(pb)}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ALL_ABILITY_KEYS.map((key) => {
          const check = sheet.savingThrows?.[key];
          return <div key={key} className="space-y-2 rounded border border-barber-gold/20 p-3">
            <label className="block space-y-1">
              <span className="text-sm font-semibold text-barber-gold">{ABILITY_LABELS[key]} · {signed(sheet.abilityMods?.[key])}</span>
              <Input type="number" min={1} max={30} aria-label={ABILITY_LABELS[key] + ", punteggio"}
                value={sheet.abilities?.[key] ?? ""} onChange={(e) => abilityScore(key, e.target.value)} disabled={disabled} className={fieldClass} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={check?.proficient ?? false} disabled={disabled}
                onChange={(e) => checkUpdate("savingThrows", key, key, "proficient", e.target.checked)} />
              TS competente · {signed(check?.value)}
            </label>
            <label className="block space-y-1">
              <span className="text-xs">Modificatore diretto</span>
              <Input type="number" value={sheet.abilityMods?.[key] ?? ""} disabled={disabled} className={fieldClass}
                onChange={(e) => {
                  const mods = { ...sheet.abilityMods };
                  const value = parseOptionalFiniteNumber(e.target.value);
                  if (value === undefined) delete mods[key]; else mods[key] = value;
                  onChange({ ...sheet, abilityMods: mods });
                }} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs">TS diretto</span>
              <Input type="number" value={check?.value ?? ""} disabled={disabled} className={fieldClass}
                onChange={(e) => {
                  const saves = { ...sheet.savingThrows };
                  const value = parseOptionalFiniteNumber(e.target.value);
                  if (value === undefined) delete saves[key]; else saves[key] = { ...check, value };
                  onChange({ ...sheet, savingThrows: saves });
                }} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs">Bonus extra TS</span>
              <Input type="number" value={check?.bonusExtra ?? ""} disabled={disabled} className={fieldClass}
                onChange={(e) => checkUpdate("savingThrows", key, key, "bonusExtra", e.target.value)} />
            </label>
          </div>;
        })}
      </div>
      <details className="space-y-2 rounded border border-barber-gold/20 p-3">
        <summary className="cursor-pointer text-sm text-barber-gold">Valori diretti di combattimento</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["Bonus competenza","proficiencyBonus"],["Iniziativa","initiative"],["Percezione passiva","passivePerception"]] as const)
            .map(([label, key]) => <label key={key} className="block space-y-1 text-xs">{label}
              <Input type="number" value={sheet[key] ?? ""} disabled={disabled} className={fieldClass}
                onChange={(e) => onChange({ ...sheet, [key]: parseOptionalFiniteNumber(e.target.value) })} />
            </label>)}
        </div>
      </details>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Velocità" value={sheet.speed ?? ""} disabled={disabled} onChange={(v) => update("speed", v || undefined)} />
        <TextField label="Sensi" value={sheet.senses ?? ""} disabled={disabled} onChange={(v) => update("senses", v || null)} />
        <TextField label="Resistenze e immunità" value={sheet.resistances ?? ""} disabled={disabled} onChange={(v) => update("resistances", v || null)} />
        <label className="block space-y-1.5">
          <span className="text-xs">Bonus extra iniziativa · Iniziativa {signed(sheet.initiative)}</span>
          <Input type="number" value={sheet.initiativeBonus ?? ""} disabled={disabled} className={fieldClass}
            onChange={(e) => update("initiativeBonus", parseOptionalFiniteNumber(e.target.value))} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!!sheet.manualHitDiceOverride} disabled={disabled}
          onChange={(e) => update("manualHitDiceOverride", e.target.checked || undefined)} />
        Personalizza dadi vita
      </label>
      {sheet.manualHitDiceOverride
        ? <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Tipo dado vita" value={sheet.hitDie ?? ""} disabled={disabled} onChange={(v) => update("hitDie", v || undefined)} />
          <label className="block space-y-1"><span className="text-xs">Totale dadi vita</span>
            <Input type="number" min={1} max={20} value={sheet.hitDiceTotal ?? ""} disabled={disabled} className={fieldClass}
              onChange={(e) => update("hitDiceTotal", parseOptionalFiniteNumber(e.target.value))} />
          </label>
        </div>
        : <p className="text-xs text-barber-paper/65">Dadi vita · {sheet.hitDiceTotal ?? "—"} {sheet.hitDie ?? ""}</p>}
    </Section>

    <Section title="Abilità" summary={skills + "/18 competenze · Percezione passiva " + (sheet.passivePerception ?? "—")}>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!!sheet.jackOfAllTrades} disabled={disabled}
          onChange={(e) => update("jackOfAllTrades", e.target.checked)} /> Factotum
      </label>
      <label className="block space-y-1">
        <span className="text-xs">Bonus extra percezione passiva</span>
        <Input type="number" value={sheet.passivePerceptionBonus ?? ""} disabled={disabled} className={fieldClass}
          onChange={(e) => update("passivePerceptionBonus", parseOptionalFiniteNumber(e.target.value))} />
      </label>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ALL_CHARACTER_SKILLS.map(({ key, label, ability }) => {
            const check = sheet.skills?.[key];
            return <div key={key} className="space-y-2 rounded border border-barber-gold/20 p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <span>{label} <small className="text-barber-paper/55">{ability.toUpperCase()}</small></span>
                <strong className="text-barber-gold">{signed(check?.value)}</strong>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <label className="flex items-center gap-1"><input aria-label={label + ", competenza"} type="checkbox" checked={!!check?.proficient} disabled={disabled}
                  onChange={(e) => checkUpdate("skills", key, ability, "proficient", e.target.checked)} /> Competenza</label>
                <label className="flex items-center gap-1"><input aria-label={label + ", maestria"} type="checkbox" checked={!!check?.expertise} disabled={disabled}
                  onChange={(e) => checkUpdate("skills", key, ability, "expertise", e.target.checked)} /> Maestria</label>
              </div>
              <label className="flex items-center gap-2 text-xs">Valore diretto
                <Input type="number" aria-label={label + ", valore diretto"} value={check?.value ?? ""} disabled={disabled}
                  className={fieldClass + " h-8 w-20"} onChange={(e) => {
                    const skills = { ...sheet.skills };
                    const value = parseOptionalFiniteNumber(e.target.value);
                    if (value === undefined) delete skills[key]; else skills[key] = { ...check, value };
                    onChange({ ...sheet, skills });
                  }} />
              </label>
              <label className="flex items-center gap-2 text-xs">Bonus extra
                <Input type="number" aria-label={label + ", bonus extra"} value={check?.bonusExtra ?? ""} disabled={disabled}
                  className={fieldClass + " h-8 w-20"} onChange={(e) => checkUpdate("skills", key, ability, "bonusExtra", e.target.value)} />
              </label>
            </div>;
          })}
      </div>
    </Section>

    {trackedFeatures && onTrackedFeaturesChange && <Section title="Capacità a usi limitati" summary={trackedFeatures.length + " capacità"}>
      {trackedFeatures.map((feat, i) => {
        const patch = (change: Partial<GmDefinedFeatureInput>) =>
          onTrackedFeaturesChange(trackedFeatures.map((f, index) => index === i ? { ...f, ...change } : f));
        return <div key={feat.id} className="space-y-2 rounded border border-barber-gold/20 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Nome capacità" value={feat.name} disabled={disabled} onChange={(v) => patch({ name: v })} />
            <label className="block space-y-1"><span className="text-xs">Origine</span>
              <select className={selectClass} value={feat.source} disabled={disabled}
                onChange={(e) => patch({ source: e.target.value as GmDefinedFeatureInput["source"] })}>
                {([["class","Classe"],["subclass","Sottoclasse"],["race","Razza"],["feat","Talento / Oggetto"],["background","Background"]] as const)
                  .map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="block space-y-1"><span className="text-xs">Usi massimi</span>
              <Input type="number" min={1} max={999} value={feat.usesMax} disabled={disabled} className={fieldClass}
                onChange={(e) => patch({ usesMax: Number(e.target.value) || 1 })} />
            </label>
            <label className="block space-y-1"><span className="text-xs">Ricarica</span>
              <select className={selectClass} value={feat.resetOn} disabled={disabled}
                onChange={(e) => patch({ resetOn: e.target.value as GmDefinedFeatureInput["resetOn"] })}>
                <option value="shortRest">Riposo breve</option><option value="longRest">Riposo lungo</option>
              </select>
            </label>
          </div>
          <TextField label="Descrizione" value={feat.description} disabled={disabled} multiline onChange={(v) => patch({ description: v })} />
          <Button type="button" variant="ghost" disabled={disabled} onClick={() => onTrackedFeaturesChange(trackedFeatures.filter((_, n) => n !== i))}>
            <Trash2 className="mr-1 h-4 w-4" /> Rimuovi capacità
          </Button>
        </div>;
      })}
      <Button type="button" variant="outline" disabled={disabled} onClick={() => onTrackedFeaturesChange([...trackedFeatures, {
        id: "feat-" + crypto.randomUUID(), name: "", source: "class", description: "", usesMax: 1, resetOn: "longRest",
      }])}><Plus className="mr-1 h-4 w-4" /> Aggiungi capacità</Button>
    </Section>}

    <Section title="Attacchi ed equipaggiamento" summary={(sheet.weaponRows?.length ?? 0) + " attacchi · " + (sheet.inventory?.length ?? 0) + " oggetti"}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 space-y-1"><span className="text-xs">Arma D&D 5e</span>
          <select className={selectClass} value={weaponId} disabled={disabled} onChange={(e) => setWeaponId(e.target.value)}>
            {QUICK_WEAPONS_5E.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={weaponProf} disabled={disabled} onChange={(e) => setWeaponProf(e.target.checked)} /> Competente</label>
        <label className="space-y-1"><span className="text-xs">Bonus magia</span>
          <select className={selectClass} value={weaponMagic} disabled={disabled} onChange={(e) => setWeaponMagic(e.target.value)}>
            {[0,1,2,3].map((n) => <option key={n} value={n}>+{n}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" disabled={disabled} onClick={addWeapon}>Calcola e aggiungi</Button>
      </div>
      {(sheet.weaponRows ?? []).map((weapon, i) => <div key={i} className="grid gap-2 rounded border border-barber-gold/20 p-3 sm:grid-cols-2">
        {([["Arma","name"],["Bonus attacco","toHit"],["Danno","damage"],["Tipo","type"]] as const).map(([label,key]) =>
          <TextField key={key} label={label} value={weapon[key]} disabled={disabled} onChange={(v) =>
            update("weaponRows", sheet.weaponRows?.map((w,n) => n === i ? { ...w, [key]: v } : w))} />)}
        <Button type="button" variant="ghost" disabled={disabled} onClick={() => update("weaponRows", sheet.weaponRows?.filter((_,n) => n !== i))}>
          <Trash2 className="mr-1 h-4 w-4" /> Rimuovi attacco
        </Button>
      </div>)}
      <Button type="button" variant="outline" disabled={disabled} onClick={() => update("weaponRows", [
        ...(sheet.weaponRows ?? []), { name: "", toHit: "", damage: "", type: "" },
      ])}><Plus className="mr-1 h-4 w-4" /> Attacco manuale</Button>
      <div className="grid gap-3 sm:grid-cols-2">
        {LISTS.map(([key,label]) => <ListField key={key} label={label} value={sheet[key]} disabled={disabled} onChange={(v) => update(key, v)} />)}
      </div>
    </Section>

    <Section title="Incantesimi" summary={spells + " incantesimi · CD " + (sheet.spellSaveDc ?? "—") + " · Attacco " + signed(sheet.spellAttackBonus ?? undefined)}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1"><span className="text-xs">Caratteristica da incantatore</span>
          <select className={selectClass} value={sheet.spellcastingAbility ?? ""} disabled={disabled}
            onChange={(e) => update("spellcastingAbility", (e.target.value || null) as CharacterSheetV1["spellcastingAbility"])}>
            <option value="">Automatica</option>
            {ALL_ABILITY_KEYS.map((k) => <option key={k} value={k}>{ABILITY_LABELS[k]}</option>)}
          </select>
        </label>
        {([["Bonus extra CD","spellDcBonus"],["Bonus extra attacco magico","spellAttackBonusExtra"]] as const).map(([label,key]) =>
          <label key={key} className="space-y-1"><span className="text-xs">{label}</span>
            <Input type="number" value={sheet[key] ?? ""} disabled={disabled} className={fieldClass}
              onChange={(e) => update(key, parseOptionalFiniteNumber(e.target.value))} />
          </label>)}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={!!sheet.manualSpellSlotsOverride} disabled={disabled}
          onChange={(e) => update("manualSpellSlotsOverride", e.target.checked || undefined)} /> Personalizza slot
      </label>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {([1,2,3,4,5,6,7,8,9] as const).map((n) => <label key={n} className="space-y-1">
          <span className="text-xs">Slot {n}°</span>
          <Input type="number" min={0} max={99} value={sheet.spellSlots?.[n] ?? ""} className={fieldClass}
            disabled={disabled || !sheet.manualSpellSlotsOverride} onChange={(e) => {
              const slots = { ...sheet.spellSlots };
              const value = parseOptionalFiniteNumber(e.target.value);
              if (value === undefined || value <= 0) delete slots[n];
              else slots[n] = Math.max(0, Math.min(99, Math.trunc(value)));
              update("spellSlots", slots);
            }} />
        </label>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {([["CD diretta","spellSaveDc"],["Attacco magico diretto","spellAttackBonus"]] as const)
          .map(([label, key]) => <label key={key} className="block space-y-1 text-xs">{label}
            <Input type="number" value={sheet[key] ?? ""} disabled={disabled} className={fieldClass}
              onChange={(e) => onChange({ ...sheet, [key]: parseOptionalFiniteNumber(e.target.value) ?? null })} />
          </label>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Classe incantatrice" value={sheet.spellcastingClass ?? ""} disabled={disabled} onChange={(v) => update("spellcastingClass", v || null)} />
        {(["cantripsKnown", "spellsPrepared"] as const).map((key) => <label key={key} className="block space-y-1 text-xs">
          {key === "cantripsKnown" ? "Trucchetti conosciuti" : "Incantesimi preparabili"}
          <Input type="number" min={0} max={200} value={sheet[key] ?? ""} disabled={disabled} className={fieldClass}
            onChange={(e) => update(key, parseOptionalFiniteNumber(e.target.value))} />
        </label>)}
      </div>
      {spellAccess.arcanumLevels.length > 0 && (
        <p className="text-sm text-barber-gold">Arcanum Mistico · uno per livello ({spellAccess.arcanumLevels.join(", ")}) · 1 uso per riposo lungo</p>
      )}
      <SpellPicker access={spellAccess} existing={sheet.spells ?? []} disabled={disabled}
        onPick={(item) => update("spells", [...(sheet.spells ?? []), item].sort((a,b) => a.level - b.level || a.name.localeCompare(b.name, "it")))} />
      <Button type="button" variant="outline" disabled={disabled} onClick={() => update("spells", [
        ...(sheet.spells ?? []), { level: 0, name: "", summary: "", prepared: true },
      ])}><Plus className="mr-1 h-4 w-4" /> Incantesimo manuale</Button>
      {(sheet.spells ?? []).map((spell, i) => <div key={i} className="space-y-2 rounded border border-barber-gold/20 p-3">
        <div className="grid gap-2 sm:grid-cols-[1fr_6rem_auto]">
          <TextField label="Nome incantesimo" value={spell.name} disabled={disabled} onChange={(v) => spellUpdate(i, { name: v })} />
          <label className="space-y-1"><span className="text-xs">Livello</span>
            <Input type="number" min={0} max={9} value={spell.level} disabled={disabled} className={fieldClass}
              onChange={(e) => spellUpdate(i, { level: Math.max(0, Math.min(9, Math.trunc(Number(e.target.value) || 0))) })} />
          </label>
          <Button type="button" variant="ghost" size="icon" aria-label={"Rimuovi " + (spell.name || "incantesimo")} disabled={disabled}
            onClick={() => update("spells", sheet.spells?.filter((_,n) => n !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>
        <TextField label="Sintesi" value={spell.summary} disabled={disabled} multiline onChange={(v) => spellUpdate(i, { summary: v })} />
        <details className="space-y-2">
          <summary className="cursor-pointer text-xs text-barber-gold">Dettagli incantesimo</summary>
          <TextField label="Testo completo" value={spell.fullTextMd ?? ""} disabled={disabled} multiline
            onChange={(v) => spellUpdate(i, { fullTextMd: v || null })} />
          <label className="block space-y-1 text-xs">Origine
            <select className={selectClass} value={spell.origin ?? ""} disabled={disabled}
              onChange={(e) => spellUpdate(i, { origin: (e.target.value || undefined) as CharacterSheetSpell["origin"] })}>
              <option value="">Non specificata</option>
              {([["class","Classe"],["subclass","Sottoclasse"],["race","Razza"],["feat","Talento"],["item","Oggetto"],["pact","Patto"],["arcanum","Arcanum"]] as const)
                .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {([["Fonte","sourceLabel"],["Usi per riposo","usesPerRest"],["Tempo di lancio","castingTimeOverride"],["Gittata","rangeOverride"]] as const)
            .map(([label, key]) => <TextField key={key} label={label} value={spell[key] ?? ""} disabled={disabled}
              onChange={(v) => spellUpdate(i, { [key]: v || undefined })} />)}
          <label className="block space-y-1 text-xs">Caratteristica
            <select className={selectClass} value={spell.ability ?? ""} disabled={disabled}
              onChange={(e) => spellUpdate(i, { ability: (e.target.value || undefined) as CharacterSheetSpell["ability"] })}>
              <option value="">Automatica</option>
              {ALL_ABILITY_KEYS.map((key) => <option key={key} value={key}>{ABILITY_LABELS[key]}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-xs">Livello di lancio
            <Input type="number" min={0} max={9} value={spell.castAtLevel ?? ""} disabled={disabled} className={fieldClass}
              onChange={(e) => spellUpdate(i, { castAtLevel: e.target.value === "" ? undefined : Math.max(0, Math.min(9, Math.trunc(Number(e.target.value)))) })} />
          </label>
        </details>
        {isArcanum(spell, spellAccess.arcanumLevels) && (
          <p className="text-xs text-barber-gold">Arcanum Mistico · senza slot</p>
        )}
        <div className="flex flex-wrap gap-3">
          {([["Preparato","prepared"],["Rituale","ritual"],["Concentrazione","concentration"],["V","verbal"],["S","somatic"],["M","material"],["Sempre preparato","alwaysPrepared"],["Richiede slot","requiresSlot"]] as const)
            .filter(([,key]) => key !== "prepared" || !isArcanum(spell, spellAccess.arcanumLevels))
            .map(([label,key]) => <label key={key} className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={!!spell[key]} disabled={disabled} onChange={(e) => spellUpdate(i, { [key]: e.target.checked })} /> {label}
            </label>)}
        </div>
      </div>)}
    </Section>

    <Section title="Privilegi e personalità" summary={"Personalità " + Object.values(sheet.personality ?? {}).filter(Boolean).length + "/4 · Testi di scheda"}>
      <div className="grid gap-3 sm:grid-cols-2">
        {([["Tratti caratteriali","traits"],["Ideali","ideals"],["Legami","bonds"],["Difetti","flaws"]] as const)
          .map(([label,key]) => <TextField key={key} label={label} value={sheet.personality?.[key] ?? ""} disabled={disabled}
            multiline onChange={(v) => personalityUpdate(key, v)} />)}
        <TextField label="Appunti di sessione" value={sheet.playerNotes ?? ""} disabled={disabled} multiline onChange={(v) => update("playerNotes", v || null)} />
        {([["Tratti di razza","raceTraitsMd"],["Tratti di sottorazza","subraceTraitsMd"],["Privilegi di classe","classFeaturesMd"],
          ["Privilegi di sottoclasse","subclassFeaturesMd"],["Privilegio background","backgroundMd"]] as const)
          .map(([label,key]) => <TextField key={key} label={label} value={sheet[key] ?? ""} disabled={disabled} multiline
            onChange={(v) => update(key, v || undefined)} />)}
      </div>
    </Section>
  </fieldset>;
}
