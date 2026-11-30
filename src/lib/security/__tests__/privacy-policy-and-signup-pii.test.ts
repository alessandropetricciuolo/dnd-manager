import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

test("auth signup notifications do not leak raw PII (name, email, phone) to Telegram", () => {
  const authActionsSource = fs.readFileSync(
    path.join(ROOT, "src/app/auth/actions.ts"),
    "utf8"
  );

  // Ensure sendAdminNotification in auth/actions.ts never ships email, phone, firstName, or lastName
  assert.doesNotMatch(authActionsSource, /📧\s*Email:/);
  assert.doesNotMatch(authActionsSource, /📱\s*Cellulare:/);
  assert.doesNotMatch(authActionsSource, /👤\s*Nome:/);
});

test("/privacy page exposes native GDPR notice, data map, mobile disclosures, and canonical URL", () => {
  const privacyPageSource = fs.readFileSync(
    path.join(ROOT, "src/app/privacy/page.tsx"),
    "utf8"
  );

  assert.match(privacyPageSource, /https:\/\/barberandragons\.com\/privacy/);
  assert.match(privacyPageSource, /Alessandro Petricciuolo/);
  assert.match(privacyPageSource, /barberanddragons@gmail\.com/);
  assert.match(privacyPageSource, /com\.barberanddragons\.mobile/);
  assert.match(privacyPageSource, /complete_barber_account_deletion/);
  assert.match(privacyPageSource, /30 giorni/);
  assert.match(privacyPageSource, /iubenda\.com\/privacy-policy\/43878034/);
});
