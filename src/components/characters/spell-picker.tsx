"use client";

import { useState } from "react";
import { useClassSpells } from "../../../mobile/src/hooks/useClassSpells";
import {
  classSpellAccess, selectableSpells, type CompendiumSpell,
} from "../../../mobile/src/lib/character-spells";
import type { CharacterSheetSpell } from "@/lib/character-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SpellPicker({ access, existing, disabled, onPick }: {
  access: ReturnType<typeof classSpellAccess>;
  existing: CharacterSheetSpell[];
  disabled: boolean;
  onPick: (spell: CharacterSheetSpell) => void;
}) {
  const [query, setQuery] = useState("");
  const [allBooks, setAllBooks] = useState(false);
  const [results, setResults] = useState<CompendiumSpell[]>([]);
  const [searching, setSearching] = useState(false);
  const showClass = Boolean(access.listClass) && !allBooks;
  const list = useClassSpells(access.listClass, showClass);
  const choices = showClass ? selectableSpells(list ?? [], existing, access, query) : results;

  async function search() {
    if (!query.trim() || searching) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/mobile/compendium/spells?q=${encodeURIComponent(query.trim())}`);
      setResults(res.ok ? (await res.json()).spells : []);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-barber-gold">
        {showClass ? `Lista di ${access.listClass}` : "PHB, Xanathar, Tasha"}
        {access.listClass && (
          <Button type="button" size="sm" variant="ghost" onClick={() => {
            setAllBooks(!allBooks);
            setQuery("");
            setResults([]);
          }}>
            {showClass ? "Cerca in tutti i manuali" : "Torna alla lista di classe"}
          </Button>
        )}
      </div>
      <div className="flex gap-2">
        <Input
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (!showClass) void search();
          }}
          placeholder={showClass ? "Filtra per nome…" : "Cerca per nome…"}
          className="border-barber-gold/30 bg-barber-dark/80 text-barber-paper"
        />
        {!showClass && <Button type="button" disabled={searching} onClick={search}>Cerca</Button>}
      </div>
      {showClass && !choices.length && (
        <p className="text-xs text-barber-paper/70">
          {!list ? "Caricamento…" : list.length ? "Nessun incantesimo disponibile." : "Lista non disponibile."}
        </p>
      )}
      <div className="max-h-52 space-y-1 overflow-y-auto">
        {choices.map(({ sourceBook: _sourceBook, ...spell }) => (
          <div key={`${spell.level}-${spell.name}`} className="flex items-center justify-between gap-2 rounded border border-barber-gold/15 p-2 text-xs">
            <span>
              {spell.name} · {spell.level === 0 ? "Trucchetto" : `${spell.level}°`}
              {access.arcanumLevels.includes(spell.level) && " · Arcanum Mistico"}
            </span>
            <Button type="button" size="sm" variant="outline" disabled={disabled}
              onClick={() => onPick({ ...spell, ...(spell.level > 0 ? { prepared: true } : {}) })}>
              Aggiungi
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
