import assert from "node:assert/strict";
import { test } from "node:test";
import { saveMobileCharacterState } from "@/lib/mobile-character-state";
import {
  buildDhCharacterRow,
  canReadDhCharacter,
  currentDerived,
  DH_CATALOG_MISSING_ERROR,
  isDaggerheartSnapshot,
  parseDhSnapshot,
  usedEntries,
} from "../access";
import { catalog, level1, level5 } from "./fixture";

test("legge il PG solo il GM o il giocatore assegnato", () => {
  const player = { userId: "p1", isGmOrAdmin: false };
  assert.equal(canReadDhCharacter(player, { assigned_to: "p1" }), true);
  assert.equal(canReadDhCharacter(player, { assigned_to: "p2" }), false);
  assert.equal(canReadDhCharacter(player, { assigned_to: null }), false);
  assert.equal(canReadDhCharacter({ userId: "g", isGmOrAdmin: true }, { assigned_to: null }), true);
});

test("la riga salvata è ricalcolata dal server", () => {
  const built = buildDhCharacterRow(catalog, { ...level5({ name: "  Zeno  " }), derived: { hp: 99 } });
  assert.ok(built.ok);
  const { rules_snapshot: snapshot, ...columns } = built.row;
  assert.deepEqual(columns, {
    name: "Zeno",
    level: 5,
    character_class: "Classe alfa",
    class_subclass: "Sottoclasse alfa-uno",
    hit_points: snapshot.derived.hp,
  });
  assert.notEqual(columns.hit_points, 99);
  assert.equal(snapshot.system, "daggerheart");
  assert.equal(snapshot.catalogVersion, "test");
  assert.deepEqual(parseDhSnapshot(JSON.parse(JSON.stringify(snapshot))), snapshot);
});

test("catalogo assente o incompleto e scelte non valide non producono righe", () => {
  assert.deepEqual(buildDhCharacterRow(null, level1()), { ok: false, error: DH_CATALOG_MISSING_ERROR });
  const without = (kind: string) => ({ ...catalog, entries: catalog.entries.filter((e) => e.kind !== kind) });
  for (const kind of ["class", "armor", "weapon", "domain_card"]) {
    assert.equal(buildDhCharacterRow(without(kind), level1()).ok, false, kind);
  }
  assert.equal(buildDhCharacterRow(catalog, level1({ name: " " })).ok, false);
  assert.equal(buildDhCharacterRow(catalog, level5({ levelUps: [] })).ok, false);
  assert.equal(buildDhCharacterRow(catalog, { level: 1 }).ok, false);
});

test("al giocatore arrivano solo le voci usate", () => {
  const built = buildDhCharacterRow(catalog, level1());
  assert.ok(built.ok);
  const { choices, derived } = built.row.rules_snapshot;
  assert.deepEqual(
    usedEntries(catalog, choices, derived)?.map((e) => e.slug),
    ["alfa", "alfa-uno", "gente", "borgo", "giubba", "lama", "targa", "rosso-1-1", "blu-1-1"]
  );
  const missing = { ...catalog, entries: catalog.entries.filter((e) => e.slug !== "borgo") };
  assert.equal(usedEntries(missing, choices, derived), null);
  // Con un catalogo che non basta più restano i valori salvati, non valori a zero.
  assert.deepEqual(currentDerived(missing, built.row.rules_snapshot), derived);
});

test("un formato diverso non è un PG Daggerheart", () => {
  for (const snapshot of [null, {}, [], "daggerheart", { system: "dnd5e" }]) {
    assert.equal(isDaggerheartSnapshot(snapshot), false);
    assert.equal(parseDhSnapshot(snapshot), null);
  }
});

test("lo stato mobile non scrive su un PG Daggerheart", async () => {
  let writes = 0;
  const result = await saveMobileCharacterState(
    "c1",
    "token",
    { expectedUpdatedAt: "2026-01-01T00:00:00.000Z", operation: { type: "hp", hitPoints: 3 } },
    {
      getUser: async () => ({ id: "p1" }),
      getCharacter: async () =>
        ({ assigned_to: "p1", campaign_id: "x", rules_snapshot: { system: "daggerheart" } }) as never,
      getProfileRole: async () => null,
      getCampaignGmId: async () => null,
      compareAndSwap: async () => {
        writes += 1;
        return null;
      },
    }
  );
  assert.equal(writes, 0);
  assert.deepEqual(result, { status: 403, body: { error: "daggerheart_character" } });
});
