import { test } from "node:test";
import assert from "node:assert/strict";
import {
  drawExtra,
  seenByGroup,
  extraPlaces,
  type Extra,
  type ExtraData,
} from "../extras";
import { buildGeographyIndex } from "../geography";
import { buildCatalog, newTab, explore } from "../regia";

test("private draws prefer fresh faces for this party and exhaust the pool before repeating", () => {
  const data = {
    session: { id: "new", party_id: "A" },
    history: [
      { extra_id: "one", session_id: "old", party_id: "A" },
      { extra_id: "two", session_id: "other", party_id: "B" },
    ],
  } as ExtraData;
  const pool = [{ id: "one" }, { id: "two" }] as Extra[];
  const used = seenByGroup(data);
  assert.deepEqual([...used], ["one"]);
  assert.equal(drawExtra(pool, used, [], () => 0)?.id, "two");
  assert.equal(drawExtra(pool, used, ["two"])?.id, "one");
  assert.equal(drawExtra(pool, used, ["two", "one"]), undefined);
  assert.equal(seenByGroup({ ...data, session: null }).size, 0);
  assert.equal(data.history.length, 2);
});
test("an inn resolves its city via a district and does not add extras to ordinary results", () => {
  const geo = {
    campaignName: "Test",
    entities: ["inn", "district"].map((id) => ({
      id,
      name: id,
      imageUrl: null,
      type: "location",
      adminOnly: false,
      telegramFallbackId: null,
    })),
    maps: [
      {
        id: "city",
        mapType: "city",
        name: "Portico",
        imageUrl: null,
        adminOnly: false,
        wikiEntityId: null,
        parentId: null,
      },
    ],
    relationships: [
      {
        id: "1",
        sourceId: "inn",
        targetId: "district",
        targetMapId: null,
        label: "Si trova in",
      },
      {
        id: "2",
        sourceId: "district",
        targetMapId: "city",
        targetId: null,
        label: "Si trova a",
      },
    ],
  };
  const places = extraPlaces(geo, buildGeographyIndex(geo));
  assert.deepEqual(places.context("inn"), { city: "city", venue: "inn" });
  assert.equal(places.context("map-city").city, "city");
  const catalog = buildCatalog({
    geo,
    viewerId: "gm",
    details: {},
    missions: [],
    media: [],
  });
  assert.deepEqual(catalog.all.map((e) => e.id).sort(), [
    "district",
    "inn",
    "map-city",
  ]);
  assert.equal(explore(newTab(), "inn").history.at(-1)?.context, "inn");
});
