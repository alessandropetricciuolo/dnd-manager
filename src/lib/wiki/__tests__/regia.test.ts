import { buildGeographyIndex, getGeographyContext } from "../geography";
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCatalog,
  explore,
  newTab,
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
    data.geo.relationships[2].label,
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

test("context notes distinguish visits, history and other planes from current placement", () => {
  for (const [label, expected] of [
    ["Di passaggio", "Di passaggio"],
    ["Ultima residenza nota prima della scomparsa", "Scomparsa · ultima residenza"],
    ["È originaria di", "Provenienza"],
    ["Collegamento astrale", "Altro piano"],
    ["Riferimento geografico — posizione attuale sconosciuta", "Posizione ignota"],
    ["Contesto della vicenda", "Vicenda"],
  ]) {
    const geo = { ...data.geo, relationships: [{ ...data.geo.relationships[2], label }] };
    const catalog = buildCatalog({ ...data, geo });
    assert.equal(catalog.related("map-city")[0].contextNote, expected);
    assert.equal(catalog.entries.get("ospite")?.contextNote, undefined);
    assert.equal(catalog.related("map-city").length, 1);
    assert.equal(buildGeographyIndex(geo).wikiToMap.has("ospite"), false);
    assert.deepEqual(getGeographyContext(geo, buildGeographyIndex(geo), "city").local, []);
  }
});

test("venue pictures and inverse visitor links work without a dedicated venue map", () => {
  const geo = {
    ...data.geo,
    entities: [...data.geo.entities, { ...data.geo.entities[0], id: "image", name: "Pianta" }],
    relationships: [
      data.geo.relationships[0],
      { ...data.geo.relationships[1], sourceId: "image", label: "Raffigura" },
      { ...data.geo.relationships[1], id: "visitor", sourceId: "porto", targetId: "ospite", label: "Viaggiatore di passaggio" },
    ],
  };
  const catalog = buildCatalog({ ...data, geo });
  for (const id of ["porto", "map-city"]) {
    const rows = catalog.related(id);
    assert.equal(rows.find(e => e.id === "ospite")?.contextNote, "Di passaggio");
    assert.equal(rows.find(e => e.id === "image")?.contextNote, "Immagine del luogo");
  }
  const hidden = buildCatalog({ ...data, geo: { ...geo, entities: geo.entities.slice(1) } });
  assert.deepEqual(hidden.related("map-city"), []);
});

test("explicit kinds take precedence, stable placements win and unrelated mentions stay out", () => {
  const guest = data.geo.relationships[2];
  const catalog = (relationships: RegiaData["geo"]["relationships"]) =>
    buildCatalog({ ...data, geo: { ...data.geo, relationships } }).related("map-city");
  assert.deepEqual(catalog([{ ...guest, label: "Di passaggio", kind: "reference" }]), []);
  assert.equal(catalog([{ ...guest, label: "Ospite", kind: "temporary" }])[0].contextNote, "Di passaggio");
  assert.equal(catalog([{ ...guest, label: "Ospite", kind: "temporary" }, { ...guest, id: "home", kind: "residence" }])[0].contextNote, undefined);
  assert.deepEqual(catalog([{ ...guest, label: "Menzionato nel testo" }]), []);
});

test("territories group visible cities by Atlas continent and keep unassigned cities reachable", () => {
  const place = (id: string, name: string, mapType: string, parentId: string | null = null) =>
    ({ ...data.geo.maps[0], id, name, mapType, parentId });
  const maps = [
    place("k", "Karandria", "continent"),
    place("p", "Portico", "city", "k"),
    place("s", "Snodo del Sigillo", "city", "k"),
    place("a", "Arcipelago di Palos", "continent"),
    place("b", "Bastione Scarlatto", "city", "k"),
    place("porto", "Porto Burrasca", "city", "a"),
    place("orphan", "Isolata", "city", "missing"),
    place("empty", "Deserto", "continent"),
    place("house", "Locanda", "building", "p"),
  ];
  const { territories } = buildCatalog({ ...data, geo: { ...data.geo, maps } });
  assert.deepEqual(territories.map(g => [g.name, g.cities.map(c => c.name)]), [
    ["Arcipelago di Palos", ["Porto Burrasca"]],
    ["Karandria", ["Bastione Scarlatto", "Portico", "Snodo del Sigillo"]],
    ["Altre città", ["Isolata"]],
  ]);
});
