import test from "node:test";
import assert from "node:assert/strict";
import { mapProjectionImageUrl, parseMapProjectionKey } from "../projection";

const id = "12345678-1234-1234-1234-123456789abc";

test("map projection keys require a complete UUID", () => {
  assert.equal(parseMapProjectionKey(`map-${id}`), id);
  for (const key of [id, `pg-${id}`, `map-${id}:extra`, "map-../../secret", "map-"]) {
    assert.equal(parseMapProjectionKey(key), null);
  }
});

test("map projection permits public HTTPS images and Telegram proxy paths", () => {
  assert.equal(mapProjectionImageUrl("https://example.com/map.png"), "https://example.com/map.png");
  assert.equal(mapProjectionImageUrl("/api/tg-image/abc"), "/api/tg-image/abc");
  for (const url of [null, "", "javascript:alert(1)", "http://localhost/map", "//example.com/map", "/api/other"]) {
    assert.equal(mapProjectionImageUrl(url), null);
  }
});
