import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

test("/support page exposes canonical URL, official contacts, mobile store disclosures, and moderation paths", () => {
  const supportPageSource = fs.readFileSync(
    path.join(ROOT, "src/app/support/page.tsx"),
    "utf8"
  );
  const faqSource = fs.readFileSync(
    path.join(ROOT, "src/app/support/support-faq-accordion.tsx"),
    "utf8"
  );
  const formSource = fs.readFileSync(
    path.join(ROOT, "src/app/support/support-ticket-form.tsx"),
    "utf8"
  );

  // Canonical URL, owner, and contact email
  assert.match(supportPageSource, /https:\/\/barberanddragons\.com\/support/);
  assert.match(supportPageSource, /Alessandro Petricciuolo/);
  assert.match(supportPageSource, /barberanddragons@gmail\.com/);
  assert.match(supportPageSource, /com\.barberanddragons\.mobile/);

  // Moderation, account deletion SLA, and core flows
  assert.match(supportPageSource, /Segnala o blocca/);
  assert.match(supportPageSource, /30 giorni/);
  assert.match(supportPageSource, /\/delete-account/);
  assert.match(supportPageSource, /\/privacy/);
  assert.match(supportPageSource, /\/forgot-password/);

  // Accessible native FAQ accordion: <details>/<summary> with no headings inside <summary>
  assert.match(faqSource, /<details/);
  assert.match(faqSource, /<summary/);
  assert.doesNotMatch(faqSource, /<summary[^>]*>[\s\S]*?<h[1-6]/i);

  // Accessible support ticket form: <fieldset>/<legend>, radio categories, autocomplete, honeypot
  assert.match(formSource, /<fieldset/);
  assert.match(formSource, /<legend/);
  assert.match(formSource, /type="radio"/);
  assert.match(formSource, /autoComplete="email"/);
  assert.match(formSource, /company_website/);
});
