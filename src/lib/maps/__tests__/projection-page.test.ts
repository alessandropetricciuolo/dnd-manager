import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as jsx from "react/jsx-runtime";
import * as maps from "../projection";
import * as images from "../../wiki/images";
import * as videos from "../../wiki/videos";

const id = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const keys = [
  "extra-" + id(10),
  "map-" + id(1),
  id(2),
  "pg-" + id(3),
  id(2) + ":" + id(4),
  "map-" + id(5),
  "map-" + id(6),
  id(7),
  id(8),
  "extra-" + id(11),
];
async function project(role: string) {
  const base = {
    campaign_id: "A",
    image_url: "/api/tg-image/test",
    admin_only: false,
  };
  const wiki = { ...base, is_campaign_document: false, archived_at: null };
  const rows: Record<string, Record<string, unknown>[]> = {
    regia_extras: [
      { ...base, id: id(10), name: "Elio", notes: "GM ONLY" },
      { ...base, id: id(11), campaign_id: "B" },
    ],
    profiles: [{ id: "user", role }],
    maps: [
      { ...base, id: id(1) },
      { ...base, id: id(5), admin_only: true },
      { ...base, id: id(6), campaign_id: "B" },
    ],
    wiki_entities: [
      {
        ...wiki,
        id: id(2),
        attributes: {
          images: [{ id: id(4), url: "https://example.com/image.jpg" }],
        },
      },
      { ...wiki, id: id(7), is_campaign_document: true },
      { ...wiki, id: id(8), archived_at: "yesterday" },
    ],
    campaign_characters: [{ ...base, id: id(3) }],
  };
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: "user" } } }) },
    from(table: string) {
      let data = rows[table];
      return {
        select() {
          return this;
        },
        eq(k: string, v: unknown) {
          data = data.filter((r) => r[k] === v);
          return this;
        },
        is(k: string, v: unknown) {
          return this.eq(k, v);
        },
        in(k: string, vs: unknown[]) {
          data = data.filter((r) => vs.includes(r[k]));
          return this;
        },
        single() {
          return { data: data[0] };
        },
        get data() {
          return data;
        },
      };
    },
  };
  const source = readFileSync(
    new URL(
      "../../../app/campaigns/[id]/gm-only/regia-immagini/proiezione/page.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const modules: Record<string, unknown> = {
    "react/jsx-runtime": jsx,
    "@/lib/wiki/images": images,
    "@/lib/wiki/videos": videos,
    "@/lib/maps/projection": maps,
    "@/utils/supabase/server": { createSupabaseServerClient: () => db },
    "next/navigation": {
      notFound() {
        throw Error("denied");
      },
    },
    "@/components/dual-source-image": { DualSourceImage: "img" },
    "@/components/gm/projection-presence": { ProjectionPresence: "presence" },
  };
  const api: Record<string, Function> = {};
  runInNewContext(js, {
    exports: api,
    require: (path: string) => modules[path],
  });
  return api.default({
    params: Promise.resolve({ id: "A" }),
    searchParams: Promise.resolve({ items: keys.join(",") }),
  });
}
test("external display preserves order and filters private, archived and cross-campaign media", async () => {
  for (const role of ["gm", "admin"]) {
    const result = await project(role);
    assert.ok(!JSON.stringify(result).includes("GM ONLY"));
    const [presence, grid] = result.props.children;
    const allowed = keys.slice(0, role === "admin" ? 6 : 5);
    assert.deepEqual(Array.from(presence.props.itemIds), allowed);
    assert.deepEqual(
      Array.from(grid.props.children, (e: { key: string }) => e.key),
      allowed,
    );
  }
  await assert.rejects(project("player"), /denied/);
});
