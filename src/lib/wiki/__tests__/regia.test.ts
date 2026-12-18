import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCatalog,
  explore,
  newTab,
  placementData,
  searchEntries,
  toggleMedia,
  type RegiaData,
} from "../regia";

const data: RegiaData = {
  viewerId: "master",
  missions: [{ id: "quest", title: "Il sigillo" }],
  geo: {
    campaignName: "Test",
    entities: ["porto", "oste", "ospite"].map((id, i) => ({
      id,
      name: ["Locanda", "Elia", "Luca"][i],
      type: i ? "npc" : "location",
      adminOnly: false,
      imageUrl: null,
      telegramFallbackId: null,
    })),
    maps: [
      {
        id: "city",
        mapType: "city",
        name: "Città Alta",
        parentId: null,
        wikiEntityId: null,
        adminOnly: false,
        imageUrl: "/api/tg-image/test",
      },
    ],
    relationships: [
      {
        id: "a",
        sourceId: "porto",
        targetMapId: "city",
        targetId: null,
        label: "Si trova a Città Alta",
      },
      {
        id: "b",
        sourceId: "oste",
        targetMapId: null,
        targetId: "porto",
        label: "Lavora presso",
      },
      {
        id: "c",
        sourceId: "ospite",
        targetMapId: "city",
        targetId: null,
        label: "Si trova a Città Bassa",
      },
    ],
  },
  details: {
    oste: {
      body: "Occhio di vetro",
      description: "Una vecchia conoscenza",
      tags: ["gilda"],
      missionId: "quest",
    },
  },
  media: [
    { id: "pg-1", title: "PG", category: "pg", image_url: "/api/tg-image/pg" },
    {
      id: "oste:2",
      entity_id: "oste",
      category: "npc",
      title: "Ritratto",
      image_url: "/api/tg-image/oste",
    },
  ],
};
test("only matching map names establish placements, preserving original labels and indirect links", () => {
  const catalog = buildCatalog(data);
  assert.deepEqual(
    catalog.related("map-city").map((e) => e.id),
    ["oste", "porto"],
  );
  assert.equal(
    placementData(data.geo).relationships[2].label,
    "Si trova a Città Bassa",
  );
  assert.deepEqual(catalog.entries.get("map-city")?.links.get("porto"), [
    "← Si trova a Città Alta",
  ]);
  assert.equal(catalog.entries.get("porto")?.media.length, 0);
});
test("global search combines body, mission, tags, names and relations", () => {
  const catalog = buildCatalog(data);
  assert.deepEqual(
    searchEntries(catalog.all, "sigillo vetro gilda locanda").map((e) => e.id),
    ["oste"],
  );
  assert.equal(searchEntries(catalog.all, "citta alta")[0].id, "map-city");
});
test("mixed media keep their original keys and order across private navigation", () => {
  const catalog = buildCatalog(data);
  const stage = ["oste:2", "map-city", "pg-1"].reduce(
    toggleMedia,
    [] as string[],
  );
  assert.deepEqual(
    stage.map((id) => catalog.media.get(id)?.title),
    ["Ritratto", "Città Alta", "PG"],
  );
  const first = newTab("map-city");
  first.history[0].scroll = 350;
  const second = explore(first, "porto");
  assert.equal(second.history[0].scroll, 350);
  assert.equal(first.cursor, 0);
  assert.deepEqual(toggleMedia(stage, "map-city"), ["oste:2", "pg-1"]);
  assert.equal(stage.length, 3);
});
