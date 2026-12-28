# Daggerheart · formato dei dati del catalogo

Riferimento per chi trascrive in `daggerheart-data/` (cartella ignorata da Git: nessun testo del manuale fuori da lì). Lo schema che fa fede è `src/lib/daggerheart/catalog.ts`; le chiavi sconosciute sono rifiutate.

Verifica, senza importare:

```sh
npx tsx --env-file=.env.local scripts/import-daggerheart-catalog.ts daggerheart-data --version prova --dry-run
```

## Voce comune

Ogni file `*.json` è un array di voci `{ kind, slug, name, page, data }`.

| Campo | Contenuto |
|---|---|
| `kind` | uno dei tipi qui sotto |
| `slug` | unico per `kind` (anche fra file diversi): nome italiano in kebab-case ASCII, senza accenti né apostrofi (`L’Ombra Lesta` → `l-ombra-lesta`). Doppioni veri: aggiungi il rango (`bastone-r4`) |
| `name` | nome italiano, come stampato |
| `page` | pagina **del file PDF** (non il numero stampato, che di solito è 2 in meno) |
| `data` | campi del tipo |

Il testo estratto dal PDF ha le cifre corrotte: ogni numero va letto sulla pagina resa a immagine (`pdftoppm`).

Controllo a matrice di tutte le classi, sottoclassi e livelli sul catalogo locale:

```sh
npx tsx scripts/check-daggerheart-matrix.ts
```

## Chi scrive quale file

I file esistenti non si riscrivono: si aggiungono file.

| File | Contenuto |
|---|---|
| `class-<classe>.json` | una classe e le sue 2 sottoclassi (8 file; il Guerriero è già in `class.json` e `subclasses.json`) |
| `domain-cards-<dominio>.json` | carte di un dominio, livelli 1–10 (per `lame` e `ossa` solo 6–10: 1–5 sono in `domain-cards.json`) |
| `weapons-<...>.json` | armi mancanti (rango 4, sedie a rotelle incantate e quanto non è in `weapons.json`) |
| `armor-rank4.json` | armature di rango 4 |
| `companion.json` | la sola voce `companion` |
| `beastforms.json` | forme bestiali |

Slug di dominio (in `class.domains` e `domain_card.domain`): `arcano`, `codice`, `grazia`, `lame`, `mezzanotte`, `ossa`, `saggezza`, `splendore`, `valore`.

Tratti: `agility` (Agilità), `strength` (Forza), `finesse` (Astuzia), `instinct` (Istinto), `presence` (Presenza), `knowledge` (Conoscenza).

## Privilegio (`feature`)

Usato ovunque compaia `features`, `feature`, `base`, ecc.

| Campo | Contenuto |
|---|---|
| `name`, `text` | obbligatori; elenchi puntati con `\n- ` |
| `modifiers` | solo effetti numerici **permanenti e sempre attivi**: `[{ "target", "value" }]`. I bonus temporanei o condizionati restano nel testo |
| `experienceBonus` | intero: bonus a una delle due Esperienze iniziali (solo origini) |
| `extraCards` | intero: carte dominio aggiuntive ottenute col privilegio (su ognuno dei privilegi di sottoclasse che le concede) |
| `grantsCompanion` | `true` sul privilegio base che dà il compagno del Ranger |
| `companionOptions` | intero: opzioni di addestramento del compagno in più (specializzazione, maestria) |
| `grantsBeastform` | `true` sul privilegio di classe che permette le forme bestiali |

`target` dei modificatori: `evasion`, `hp`, `stress`, `armorScore`, `thresholds` (entrambe le soglie), `severeThreshold`, `physicalDamage`, `weaponDamage`, `trait:<tratto>`. `weaponDamage` nel privilegio di un'arma vale solo per quell'arma; su carte e altri privilegi per tutte le armi.
`value`: intero, `"level"`, `"proficiency"`, `"trait:<tratto>"` (il tratto) oppure `"half:<tratto>"` (metà del tratto per eccesso). Un tratto negativo non diventa un malus.
Facoltativi: `or` (secondo valore, vale il maggiore), `when` (`armored` | `unarmored`), `range` (solo `weaponDamage`: portata delle armi interessate).

Punti Ferita, Stress e Punteggio di Armatura si fermano a 12.

## Tipi

### `class`
`domains` (2 slug), `evasion`, `hp`, `stress` (interi), `ignoresBurden` (bool), `hopeFeature` (privilegio), `features` (privilegi di classe), `suggestedTraits` (tutti e sei i tratti), `items`, `backgroundQuestions`, `bonds` (liste di testi).

### `subclass`
`classSlug`, `spellcastTrait` (tratto, solo se la sottoclasse è da Incantatore), `base`, `specialization`, `mastery` (liste di privilegi). Le scelte fatte alla creazione (un elemento, ecc.) restano nel testo.

### `ancestry`, `community`
`features`.

### `domain_card`
`domain`, `level` (1–10), `cardType`, `recallCost` (intero ≥ 0), `text`; facoltativi: `modifiers` (attivi solo in dotazione), `permanentChoice` `{ pick, options: [{ id, label, modifiers }] }` (vantaggi permanenti a scelta), `alwaysVault` (la carta resta in riserva), `alwaysLoadout` (resta in dotazione e non conta per il limite), `requiresDomainCards` (i `modifiers` valgono solo con almeno tante carte di quel dominio in dotazione, questa compresa), `unarmored` `{ score, trait, thresholds: [{ major, severe }] × 4 ranghi }` (valori base senza armatura: punteggio `score` + tratto), `experienceBoost` `[{ count, bonus }]` (bonus permanente alle Esperienze: il giocatore sceglie una combinazione).

### `weapon`
`tier` (1–4), `slot` (`primary` | `secondary`), `trait` (tratto, oppure `spellcast` per chi usa il tratto da Incantatore), `range` (`Mischia`, `Prossima`, `Ravvicinata`, `Lontana`, `Remota`), `die` (`d4`, `d6`, `d8`, `d10`, `d12`, `d20`), `bonus` (intero, anche 0), `damageType` (`physical` | `magic`), `burden` (1 | 2), `feature` facoltativo.

### `armor`
`tier` (1–4), `major`, `severe` (soglie base), `score` (punteggio), `feature` facoltativo (più modificatori se tocca più valori, es. un malus a tutti i tratti: sei voci `trait:*`).

### `companion` (una sola voce, slug `compagno`)
| Campo | Contenuto |
|---|---|
| `evasion`, `stress` | valori iniziali (lo Stress è il numero di caselle piene sulla scheda) |
| `damageDie`, `range` | dado e portata iniziali |
| `ranges` | portate in ordine crescente, comprendente `range` |
| `features` | regole del compagno da stampare (privilegi) |
| `experienceExamples` | lista di testi |
| `options` | addestramento: `{ id, name, text, max, effect?, amount? }`; `max` = numero di caselle; `name` unico |

`effect`: `evasion`, `stress`, `experience` (si sceglie l'Esperienza), `attack` (si sceglie dado o portata, un passo), `hope` (casella Speranza del PG in più). `amount` predefinito 1. Senza `effect` l'opzione è solo descrittiva. `id` in kebab-case.

Il codice assegna un'opzione per ogni livello successivo a quello in cui si ottiene il compagno, più i `companionOptions`, e una nuova Esperienza ai livelli 2, 5 e 8 successivi.

### `beastform` (una voce per forma)
| Campo | Contenuto |
|---|---|
| `tier` | rango 1–4 |
| `examples` | animali di esempio |
| `trait`, `traitBonus`, `evasionBonus` | facoltativi (assenti nelle forme che potenziano) |
| `attack` | `{ trait, range, die, bonus }`, facoltativo; danni fisici |
| `advantages` | lista di verbi (anche vuota) |
| `features` | privilegi (anche vuota); i bonus restano nel testo, non si usano `modifiers` |
| `upgrade` | `{ baseTiers, damageBonus, traitBonus, evasionBonus, dieSteps? }` per le forme che potenziano una di rango inferiore |
| `hybrid` | `{ baseTiers, forms, advantages, features, stress }` per le ibride (`stress`: segni aggiuntivi) |
