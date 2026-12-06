import { test, expect } from "@playwright/test";
import { loadE2ECredentials } from "../helpers/fixtures";

test.describe("GM — schermo live", () => {
  const { campaigns } = loadE2ECredentials();

  test("gm-screen v2 resta cliccabile prima e dopo il pannello Audio", async ({ page }) => {
    await page.goto(`/campaigns/${campaigns.longId}/gm-screen-v2`);
    const grid = page.getByRole("button", { name: "Griglia Modulare", exact: true });
    await grid.click();
    await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Apri Audio", exact: true }).click();
    const audio = page.getByRole("dialog", { name: "Audio", exact: true });
    await expect(audio).toBeVisible();
    await audio.getByRole("button", { name: "Chiudi", exact: true }).click();
    await expect(audio).toBeHidden();
    await page.getByRole("button", { name: "Plancia Tattica", exact: true }).click();
    await expect(page.getByRole("button", { name: "Solo 1", exact: true })).toBeVisible();
  });

  test("gm-screen oneshot mostra tracker iniziativa", async ({ page }) => {
    await page.goto(`/campaigns/${campaigns.oneshotPlayedId}/gm-screen`);
    await expect(page.getByRole("button", { name: /Apri Initiative Tracker|Chiudi Initiative Tracker/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Apri Regia Immagini" })).toBeVisible();
    await page.getByRole("button", { name: "Apri Sussurri Segreti" }).click();
    const whispers = page.getByRole("dialog", { name: "Sussurri Segreti" });
    await expect(whispers.getByRole("combobox", { name: "Sessione" })).toBeVisible();
    await expect(whispers.getByRole("textbox", { name: "Cerca giocatore" })).toBeVisible();
    const session = whispers.getByRole("combobox", { name: "Sessione" });
    if (await session.locator("option").count() > 1) {
      await session.selectOption({ index: 1 });
      await expect(whispers.getByRole("heading", { name: /Iscritti confermati|Giocatori del tavolo/ })).toBeVisible();
      await expect(whispers.getByRole("button", { name: "Elenco del tavolo non disponibile. Riprova" })).toHaveCount(0);
      await session.selectOption("");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(whispers.getByRole("combobox", { name: "Sessione" })).toBeVisible();
    await expect(whispers.getByRole("textbox", { name: "Cerca giocatore" })).toBeVisible();
  });

  test("gm-screen long mostra pannelli campagna lunga", async ({ page }) => {
    await page.goto(`/campaigns/${campaigns.longId}/gm-screen`);
    await expect(page.getByText("Durante sessione")).toBeVisible({ timeout: 20_000 });
  });

  test("gm-screen torneo mostra gestione e tabellone", async ({ page }) => {
    await page.goto(`/campaigns/${campaigns.torneoId}/gm-screen`);
    await expect(page.getByRole("tab", { name: /Gestione|Tabellone/i }).first()).toBeVisible({
      timeout: 20_000,
    });
  });
});
