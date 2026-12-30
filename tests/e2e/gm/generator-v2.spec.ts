import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { execFileSync } from 'node:child_process';

test.describe('Generatore V2', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.beforeEach(async ({ context, request }) => {
    if (process.env.SHEET_V2_ISOLATED_TEST) {
      const cookie = await (await request.get('http://127.0.0.1:54449/__test/session')).json();
      await context.addCookies([{ ...cookie, url: 'http://localhost:3119', sameSite: 'Lax' }]);
    }
  });
  test('scelte, competenze Sapienza e download completo; V1 resta disponibile', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/generator-v2');
    if (page.url().includes('/login')) {
      const credentials = (process.env.SHEET_V2_ISOLATED_TEST ? { email: 'sheet-test@example.test', password: 'local-test-password' } : JSON.parse(fs.readFileSync('tests/e2e/.auth/credentials.json', 'utf8')).admin);
      await page.locator('#email').fill(credentials.email);
      await page.locator('#password').fill(credentials.password);
      await page.getByRole('button', { name: 'Entra nella Taverna' }).click();
      await page.waitForURL('**/dashboard**'); await page.goto('/generator-v2');
    }
    await expect(page.getByRole('heading', { name: 'Generatore V2' })).toBeVisible();
    await expect(page.locator('#classSubclass option')).toHaveCount(9);
    await page.locator('#characterName').fill('Bardo V2 verifica');
    await page.locator('#raceSlug').selectOption('halfling');
    await page.locator('#backgroundSlug').selectOption('intrattenitore');
    const loreValue = await page.locator('#classSubclass option').filter({ hasText: 'Collegio della Sapienza' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(loreValue!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Conferma e genera PDF' })).toBeVisible();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();
    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section.getByRole('button', { name: 'Genera scheda V2', exact: true })).toBeEnabled();
    const downloadPromise = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await downloadPromise;
    expect(await download.failure()).toBeNull();
    const destination = test.info().outputPath('bardo-v2.pdf'); await download.saveAs(destination);
    expect(fs.readFileSync(destination).subarray(0, 5).toString()).toBe('%PDF-');
    await page.screenshot({ path: test.info().outputPath('generatore-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: test.info().outputPath('generatore-v2-mobile.png'), fullPage: false });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await page.goto('/generator');
    await expect(page.getByRole('heading', { name: 'Generatore Schede D&D (HTML)' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Prova il Generatore V2' })).toBeVisible();
  });


  test('Barbaro: selezione dei totem e download; tutti i sette cammini esportano',async({page})=>{
    test.setTimeout(180_000);
    await page.goto('/generator-v2?classLabel=Barbaro');
    await expect(page.locator('#classLabel')).toHaveValue('Barbaro');
    await expect(page.locator('#classSubclass option')).toHaveCount(8);
    await page.locator('#characterName').fill('Barbaro V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');await page.locator('#backgroundSlug').selectOption('soldato');
    const totem=await page.locator('#classSubclass option').filter({hasText:'Combattente Totemico'}).getAttribute('value');
    await page.locator('#classSubclass').selectOption(totem!);await page.locator('#level').fill('14');
    await page.getByRole('button',{name:'Genera Scheda',exact:true}).click();
    await page.getByRole('button',{name:'Conferma e genera PDF'}).click();
    const section=page.getByRole('region',{name:'Esportazione scheda V2'});
    await section.getByLabel('Spirito Totemico (livello 3)').selectOption('Lupo');
    await section.getByLabel('Aspetto della Bestia (livello 6)').selectOption('Orso');
    await section.getByLabel('Sintonia Totemica (livello 14)').selectOption('Aquila');
    const pending=page.waitForEvent('download');await section.getByRole('button',{name:'Genera scheda V2',exact:true}).click();
    const download=await pending;expect(await download.failure()).toBeNull();await download.saveAs(test.info().outputPath('barbaro-totemico-v2.pdf'));
    for(const path of ['Cammino del Berserker','Cammino del Combattente Totemico','Cammino del Guardiano Ancestrale',"Cammino dell'Araldo della Tempesta",'Cammino dello Zelota','Cammino della Bestia','Cammino della Magia Selvaggia']){
      const response=await page.request.post('/api/sheet-pdf-v2',{data:{input:{classLabel:'Barbaro',characterName:path,raceSlug:'umano',backgroundSlug:'soldato',classSubclass:path,level:'20'}}});
      expect(response.status(),path+': '+(response.status()!==200?await response.text():'')).toBe(200);expect((await response.body()).subarray(0,5).toString()).toBe('%PDF-');
    }
    const invalidChoice=await page.request.post('/api/sheet-pdf-v2',{data:{input:{classLabel:'Barbaro',characterName:'Test',raceSlug:'umano',backgroundSlug:'soldato',classSubclass:'Cammino del Berserker',level:'5'},barbarianChoices:{storm:'Mare'}}});
    expect(invalidChoice.status()).toBe(422);
    await page.screenshot({path:test.info().outputPath('barbaro-v2-desktop.png'),fullPage:true});
    await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
  });

  test('Chierico: scelte della Conoscenza, download e tredici domini',async({page})=>{
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Chierico');
    await expect(page.locator('#classLabel')).toHaveValue('Chierico');
    await expect(page.locator('#classSubclass option')).toHaveCount(14);
    await page.locator('#characterName').fill('Chierico V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');await page.locator('#backgroundSlug').selectOption('accolito');
    const domain=await page.locator('#classSubclass option').filter({hasText:'Dominio della Conoscenza'}).getAttribute('value');
    await page.locator('#classSubclass').selectOption(domain!);await page.locator('#level').fill('5');
    await page.getByRole('button',{name:'Genera Scheda',exact:true}).click();
    await page.getByRole('button',{name:'Conferma e genera PDF'}).click();
    const section=page.getByRole('region',{name:'Esportazione scheda V2'});
    await expect(section.getByRole('checkbox',{checked:true})).toHaveCount(2);
    await section.getByRole('checkbox',{checked:true}).first().uncheck();
    await expect(section.getByRole('button',{name:'Genera scheda V2',exact:true})).toBeDisabled();
    await section.getByRole('checkbox',{checked:false}).first().check();
    await section.getByLabel('Linguaggio aggiuntivo 1').selectOption('Draconico');
    await section.getByLabel('Linguaggio aggiuntivo 2').selectOption('Silvano');
    const pending=page.waitForEvent('download');await section.getByRole('button',{name:'Genera scheda V2',exact:true}).click();
    const download=await pending;expect(await download.failure()).toBeNull();await download.saveAs(test.info().outputPath('chierico-conoscenza-v2.pdf'));
    const names=['Dominio della Conoscenza','Dominio della Guerra',"Dominio dell'Inganno",'Dominio della Luce','Dominio della Natura','Dominio della Tempesta','Dominio della Vita','Dominio della Forgia','Dominio della Tomba','Dominio del Crepuscolo',"Dominio dell'Ordine",'Dominio della Pace','Dominio della Morte'];
    for(const classSubclass of names){const response=await page.request.post('/api/sheet-pdf-v2',{data:{input:{classLabel:'Chierico',characterName:classSubclass,raceSlug:'umano',backgroundSlug:'accolito',classSubclass,level:'9'},...(classSubclass==='Dominio della Natura'?{clericChoices:{skills:['survival'],druidCantrip:'Frusta di Spine'}}:{})}});expect(response.status(),classSubclass+': '+(response.status()!==200?await response.text():'')).toBe(200);expect((await response.body()).subarray(0,5).toString()).toBe('%PDF-');}
    const invalid=await page.request.post('/api/sheet-pdf-v2',{data:{input:{classLabel:'Chierico',characterName:'Test',raceSlug:'umano',backgroundSlug:'accolito',classSubclass:'Dominio della Vita',level:'1'},clericChoices:{skills:['arcana']}}});expect(invalid.status()).toBe(422);
    await page.screenshot({path:test.info().outputPath('chierico-v2-desktop.png'),fullPage:true});
    await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();

    await page.goto('/generator-v2?classLabel=Chierico');
    await page.locator('#characterName').fill('Chierico della Morte');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('accolito');
    await page.locator('#classSubclass').selectOption('Dominio della Morte');
    await page.getByRole('button',{name:'Genera Scheda',exact:true}).click();
    await page.getByRole('button',{name:'Conferma e genera PDF'}).click();
    await section.getByLabel('Trucchetto di necromanzia (Mietitore)').selectOption('Rintocco dei Morti');
    const deathDownload=page.waitForEvent('download');
    await section.getByRole('button',{name:'Genera scheda V2',exact:true}).click();
    expect(await (await deathDownload).failure()).toBeNull();
  });

  test('Chierico della Vita: salva il PDF V2 e i dati della scheda nel personaggio', async ({ page, request }) => {
    test.skip(!process.env.SHEET_V2_ISOLATED_TEST, 'Richiede il personaggio fittizio del backend locale');
    test.setTimeout(60_000);
    const campaignId = '00000000-0000-4000-8000-000000000101';
    const characterId = '00000000-0000-4000-8000-000000000102';
    await page.goto(`/generator-v2?classLabel=Chierico&campaignId=${campaignId}&characterId=${characterId}`);
    await page.locator('#characterName').fill('Aerion');
    await page.locator('#raceSlug').selectOption('tiefling');
    await page.locator('#backgroundSlug').selectOption('accolito');
    const lifeDomain = page.locator('#classSubclass option').filter({ hasText: 'Dominio della Vita' });
    await page.locator('#classSubclass').selectOption((await lifeDomain.getAttribute('value'))!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();
    await page.getByRole('button', { name: 'Salva scheda V2 nel personaggio' }).click();
    await expect(page.getByText('Scheda V2 salvata nella scheda del personaggio.', { exact: true }).first()).toBeVisible();

    const response = await request.get('http://127.0.0.1:54449/__test/saved-sheet');
    const { pdfSignature, update } = await response.json();
    expect(pdfSignature).toBe('%PDF-');
    expect(update.sheet_file_path).toMatch(/Aerion-v2\.pdf$/);
    expect(update.rules_snapshot.character_sheet).toMatchObject({
      source: 'generator', classLabel: 'Chierico', classSubclass: 'Dominio della Vita', level: 5,
      weaponRows: expect.arrayContaining([expect.objectContaining({ itemId: expect.any(String) })]),
      spells: expect.arrayContaining([
        expect.objectContaining({ origin: 'class' }),
        expect.objectContaining({ origin: 'race' }),
      ]),
    });
  });

  test('Druido: scelta del Circolo della Terra, ambiente, trucchetto e PDF V2',async({page})=>{
    test.setTimeout(180_000);
    await page.goto('/generator-v2?classLabel=Druido');
    await expect(page.locator('#classLabel')).toHaveValue('Druido');
    await page.locator('#characterName').fill('Druido V2 verifica');
    await page.locator('#raceSlug').selectOption('elfo');
    await page.locator('#backgroundSlug').selectOption('eremita');
    const circle=await page.locator('#classSubclass option').filter({hasText:'Circolo della Terra'}).getAttribute('value');
    await page.locator('#classSubclass').selectOption(circle!);
    await page.locator('#level').fill('5');
    await page.getByRole('button',{name:'Genera Scheda',exact:true}).click();
    await page.getByRole('button',{name:'Conferma e genera PDF'}).click();
    const section=page.getByRole('region',{name:'Esportazione scheda V2'});
    await expect(section.getByLabel('Terreno del Circolo della Terra')).toBeVisible();
    await section.getByLabel('Terreno del Circolo della Terra').selectOption('Palude');
    const cantrip=section.getByLabel('Trucchetto aggiuntivo del Circolo della Terra');
    await cantrip.selectOption({index:0});
    const pending=page.waitForEvent('download');
    await section.getByRole('button',{name:'Genera scheda V2',exact:true}).click();
    const download=await pending;expect(await download.failure()).toBeNull();
    const destination=test.info().outputPath('druido-terra-v2.pdf');await download.saveAs(destination);
    const pdf=fs.readFileSync(destination);expect(pdf.subarray(0,5).toString()).toBe('%PDF-');
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(3);
    const invalidChoice=await page.request.post('/api/sheet-pdf-v2',{data:{input:{classLabel:'Druido',characterName:'Scelta incompatibile',raceSlug:'elfo',backgroundSlug:'eremita',classSubclass:'Circolo della Luna',level:'5'},druidChoices:{landTerrain:'Foresta'}}});
    expect(invalidChoice.status()).toBe(422);
    await page.screenshot({path:test.info().outputPath('druido-v2-desktop.png'),fullPage:true});
  });

  test('Guerriero: selezione dello stile, download e tutti gli otto archetipi esportano', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Guerriero');
    await expect(page.locator('#classLabel')).toHaveValue('Guerriero');
    await expect(page.locator('#classSubclass option')).toHaveCount(9);
    await page.locator('#characterName').fill('Guerriero V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('soldato');
    const bm = await page.locator('#classSubclass option').filter({ hasText: 'Maestro di Battaglia' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(bm!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();
    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section.getByLabel('Stile di combattimento')).toBeVisible();
    await section.getByLabel('Stile di combattimento').selectOption('Duellare');
    const pending = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    const destination = test.info().outputPath('guerriero-bm-v2.pdf');
    await download.saveAs(destination);
    const pdf = fs.readFileSync(destination);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(2);

    const archetypes = [
      'Campione',
      'Maestro di Battaglia',
      'Cavaliere Mistico',
      'Arciere Arcano',
      'Cavaliere Errante',
      'Samurai',
      'Cavaliere Runico',
      'Guerriero Psionico',
    ];
    for (const classSubclass of archetypes) {
      const response = await page.request.post('/api/sheet-pdf-v2', {
        data: {
          input: {
            classLabel: 'Guerriero',
            characterName: classSubclass,
            raceSlug: 'umano',
            backgroundSlug: 'soldato',
            classSubclass,
            level: '10',
          },
          fighterChoices: { fightingStyle: 'Duellare' },
        },
      });
      expect(response.status(), classSubclass + ': ' + (response.status() !== 200 ? await response.text() : '')).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }

    const invalidChoice = await page.request.post('/api/sheet-pdf-v2', {
      data: {
        input: {
          classLabel: 'Barbaro',
          characterName: 'Scelta errata',
          raceSlug: 'umano',
          backgroundSlug: 'soldato',
          classSubclass: 'Cammino del Berserker',
          level: '5',
        },
        fighterChoices: { fightingStyle: 'Duellare' },
      },
    });
    expect(invalidChoice.status()).toBe(422);

    await page.screenshot({ path: test.info().outputPath('guerriero-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test('Ladro: opzioni, download e tutti i nove archetipi esportano', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Ladro');
    await expect(page.locator('#classLabel')).toHaveValue('Ladro');
    await expect(page.locator('#classSubclass option')).toHaveCount(10);
    await page.locator('#characterName').fill('Ladro V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('criminale');
    const sw = await page.locator('#classSubclass option').filter({ hasText: 'Spadaccino' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(sw!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();
    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    const pending = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    const destination = test.info().outputPath('ladro-spadaccino-v2.pdf');
    await download.saveAs(destination);
    const pdf = fs.readFileSync(destination);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(2);

    const archetypes = [
      'Furfante',
      'Assassino',
      'Mistificatore Arcano',
      'Esploratore',
      'Indagatore',
      'Pianificatore',
      'Spadaccino',
      'Fantasma',
      'Lama Spirituale',
    ];
    for (const classSubclass of archetypes) {
      const response = await page.request.post('/api/sheet-pdf-v2', {
        data: {
          input: {
            classLabel: 'Ladro',
            characterName: classSubclass,
            raceSlug: 'umano',
            backgroundSlug: 'criminale',
            classSubclass,
            level: '5',
          },
        },
      });
      expect(response.status(), classSubclass + ': ' + (response.status() !== 200 ? await response.text() : '')).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }

    const invalidChoice = await page.request.post('/api/sheet-pdf-v2', {
      data: {
        input: {
          classLabel: 'Barbaro',
          characterName: 'Scelta errata',
          raceSlug: 'umano',
          backgroundSlug: 'soldato',
          classSubclass: 'Cammino del Berserker',
          level: '5',
        },
        rogueChoices: { mastermindGamingSet: 'Set di dadi' },
      },
    });
    expect(invalidChoice.status()).toBe(422);

    await page.screenshot({ path: test.info().outputPath('ladro-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test('Mago: scelte Tradizione Arcana, download e tutte le 11 tradizioni esportano', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Mago');
    await expect(page.locator('#classLabel')).toHaveValue('Mago');
    await expect(page.locator('#classSubclass option')).toHaveCount(12);
    await page.locator('#characterName').fill('Mago V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('sapiente');
    const tradition = await page.locator('#classSubclass option').filter({ hasText: 'Canto della Lama' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(tradition!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();

    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section.getByLabel('Arma da mischia ad una mano (Arte della Guerra e del Canto)')).toBeVisible();
    await section.getByLabel('Arma da mischia ad una mano (Arte della Guerra e del Canto)').selectOption('Stocco');

    const pending = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    await download.saveAs(test.info().outputPath('mago-canto-lama-v2.pdf'));

    const traditions = [
      'Scuola di Abiurazione',
      'Scuola di Ammaliamento',
      'Scuola di Divinazione',
      'Scuola di Evocazione',
      'Scuola di Illusione',
      'Scuola di Invocazione',
      'Scuola di Necromanzia',
      'Scuola di Trasmutazione',
      'Magia della Guerra',
      'Canto della Lama',
      'Ordine degli Scribi',
    ];

    for (const sub of traditions) {
      const response = await page.request.post('/api/sheet-pdf-v2', {
        data: {
          input: {
            classLabel: 'Mago',
            characterName: sub,
            raceSlug: 'umano',
            backgroundSlug: 'sapiente',
            classSubclass: sub,
            level: '14',
          },
          wizardChoices: sub === 'Canto della Lama' ? { bladesingerWeapon: 'Stocco' } : undefined,
        },
      });
      expect(response.status(), sub + ': ' + (response.status() !== 200 ? await response.text() : '')).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }

    const invalid = await page.request.post('/api/sheet-pdf-v2', {
      data: {
        input: {
          classLabel: 'Mago',
          characterName: 'Test',
          raceSlug: 'umano',
          backgroundSlug: 'sapiente',
          classSubclass: 'Scuola di Evocazione',
          level: '5',
        },
        wizardChoices: { bladesingerWeapon: 'Spada laser' },
      },
    });
    expect(invalid.status()).toBe(400);

    await page.screenshot({ path: test.info().outputPath('mago-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test('Monaco: scelte Kensei, download e tutte le 8 tradizioni esportano', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Monaco');
    await expect(page.locator('#classLabel')).toHaveValue('Monaco');
    await expect(page.locator('#classSubclass option')).toHaveCount(9);
    await page.locator('#characterName').fill('Monaco V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('eremita');
    const tradition = await page.locator('#classSubclass option').filter({ hasText: 'Kensei' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(tradition!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();

    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section.getByLabel('Arma Kensei da mischia')).toBeVisible();
    await section.getByLabel('Arma Kensei da mischia').selectOption('Spada lunga');
    await expect(section.getByLabel('Arma Kensei a distanza')).toBeVisible();
    await section.getByLabel('Arma Kensei a distanza').selectOption('Arco lungo');

    const pending = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    await download.saveAs(test.info().outputPath('monaco-kensei-v2.pdf'));

    const traditions = [
      'Via della Mano Aperta',
      "Via dell'Ombra",
      'Via dei Quattro Elementi',
      'Via del Kensei',
      'Via del Maestro Ubriaco',
      "Via dell'Anima Solare",
      'Via del Sé Astrale',
      'Via della Misericordia',
    ];

    for (const sub of traditions) {
      const response = await page.request.post('/api/sheet-pdf-v2', {
        data: {
          input: {
            classLabel: 'Monaco',
            characterName: sub,
            raceSlug: 'umano',
            backgroundSlug: 'eremita',
            classSubclass: sub,
            level: '14',
          },
          monkChoices: sub === 'Via del Kensei' ? { kenseiMeleeWeapon: 'Spada lunga', kenseiRangedWeapon: 'Arco lungo' } : undefined,
        },
      });
      expect(response.status(), sub + ': ' + (response.status() !== 200 ? await response.text() : '')).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }

    const invalid = await page.request.post('/api/sheet-pdf-v2', {
      data: {
        input: {
          classLabel: 'Monaco',
          characterName: 'Test',
          raceSlug: 'umano',
          backgroundSlug: 'eremita',
          classSubclass: 'Via della Mano Aperta',
          level: '5',
        },
        monkChoices: { kenseiMeleeWeapon: 'Arma inventata' },
      },
    });
    expect(invalid.status()).toBe(400);

    await page.screenshot({ path: test.info().outputPath('monaco-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test('Paladino: stile di combattimento, download e tutte le 8 sottoclassi esportano', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Paladino');
    await expect(page.locator('#classLabel')).toHaveValue('Paladino');
    await expect(page.locator('#classSubclass option')).toHaveCount(9);
    await page.locator('#characterName').fill('Paladino V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('nobile');
    const oath = await page.locator('#classSubclass option').filter({ hasText: 'Devozione' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(oath!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();

    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section.getByLabel('Scegli lo stile di combattimento')).toBeVisible();
    await section.getByLabel('Scegli lo stile di combattimento').selectOption('Difesa');

    const pending = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    await download.saveAs(test.info().outputPath('paladino-devozione-v2.pdf'));

    const oaths = [
      'Giuramento di Devozione',
      'Giuramento degli Antichi',
      'Giuramento di Vendetta',
      'Giuramento di Conquista',
      'Giuramento di Redenzione',
      'Giuramento di Gloria',
      'Giuramento delle Sentinelle',
      'Apostata',
    ];

    for (const sub of oaths) {
      const response = await page.request.post('/api/sheet-pdf-v2', {
        data: {
          input: {
            classLabel: 'Paladino',
            characterName: sub,
            raceSlug: 'umano',
            backgroundSlug: 'nobile',
            classSubclass: sub,
            level: '14',
          },
          paladinChoices: { fightingStyle: 'Difesa' },
        },
      });
      expect(response.status(), sub + ': ' + (response.status() !== 200 ? await response.text() : '')).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }

    const invalid = await page.request.post('/api/sheet-pdf-v2', {
      data: {
        input: {
          classLabel: 'Paladino',
          characterName: 'Test',
          raceSlug: 'umano',
          backgroundSlug: 'nobile',
          classSubclass: 'Giuramento di Devozione',
          level: '5',
        },
        paladinChoices: { fightingStyle: 'Stile Inesistente' },
      },
    });
    expect(invalid.status()).toBe(400);

    await page.screenshot({ path: test.info().outputPath('paladino-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test('Ranger: stile di combattimento, download e tutti i 7 archetipi esportano', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Ranger');
    await expect(page.locator('#classLabel')).toHaveValue('Ranger');
    await expect(page.locator('#classSubclass option')).toHaveCount(8);
    await page.locator('#characterName').fill('Ranger V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('forestiero');
    const hunter = await page.locator('#classSubclass option').filter({ hasText: 'Cacciatore' }).first().getAttribute('value');
    await page.locator('#classSubclass').selectOption(hunter!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();

    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section.getByLabel('Scegli lo stile di combattimento')).toBeVisible();
    await section.getByLabel('Scegli lo stile di combattimento').selectOption('Tiro');

    const pending = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    await download.saveAs(test.info().outputPath('ranger-cacciatore-v2.pdf'));

    const archetypes = [
      'Cacciatore',
      'Signore delle Bestie',
      'Cacciatore delle Tenebre',
      'Uccisore di Mostri',
      "Viandante dell'Orizzonte",
      'Custode degli Sciami',
      'Viandante Fatato',
    ];

    for (const sub of archetypes) {
      const response = await page.request.post('/api/sheet-pdf-v2', {
        data: {
          input: {
            classLabel: 'Ranger',
            characterName: sub,
            raceSlug: 'umano',
            backgroundSlug: 'forestiero',
            classSubclass: sub,
            level: '14',
          },
          rangerChoices: { fightingStyle: 'Tiro' },
        },
      });
      expect(response.status(), sub + ': ' + (response.status() !== 200 ? await response.text() : '')).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }

    const invalid = await page.request.post('/api/sheet-pdf-v2', {
      data: {
        input: {
          classLabel: 'Ranger',
          characterName: 'Test',
          raceSlug: 'umano',
          backgroundSlug: 'forestiero',
          classSubclass: 'Cacciatore',
          level: '5',
        },
        rangerChoices: { fightingStyle: 'Stile Inesistente' },
      },
    });
    expect(invalid.status()).toBe(400);

    await page.screenshot({ path: test.info().outputPath('ranger-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test('Stregone: opzioni origine, metamagia, download e tutte le 7 origini esportano', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Stregone');
    await expect(page.locator('#classLabel')).toHaveValue('Stregone');
    await expect(page.locator('#classSubclass option')).toHaveCount(8);
    await page.locator('#characterName').fill('Stregone V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('sapiente');
    const draconic = await page.locator('#classSubclass option').filter({ hasText: 'Discendenza' }).first().getAttribute('value');
    await page.locator('#classSubclass').selectOption(draconic!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();

    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section.getByLabel('Antenato Draconico')).toBeVisible();
    await section.getByLabel('Antenato Draconico').selectOption('Rosso');

    const pending = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    await download.saveAs(test.info().outputPath('stregone-draconico-v2.pdf'));

    const origins = [
      'Discendenza draconica',
      'Magia selvaggia',
      'Anima Divina',
      'Magia delle Ombre',
      'Stregoneria della Tempesta',
      'Anima Meccanica',
      'Mente Aberrante',
    ];

    for (const sub of origins) {
      const response = await page.request.post('/api/sheet-pdf-v2', {
        data: {
          input: {
            classLabel: 'Stregone',
            characterName: sub,
            raceSlug: 'umano',
            backgroundSlug: 'sapiente',
            classSubclass: sub,
            level: '14',
          },
          sorcererChoices: {
            metamagic: ['Incantesimo Rapido', 'Incantesimo Raddoppiato', 'Incantesimo Celato'],
            draconicAncestry: 'Rosso',
            divineAffinity: 'Bene',
          },
        },
      });
      expect(response.status(), sub + ': ' + (response.status() !== 200 ? await response.text() : '')).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }

    const invalid = await page.request.post('/api/sheet-pdf-v2', {
      data: {
        input: {
          classLabel: 'Stregone',
          characterName: 'Test',
          raceSlug: 'umano',
          backgroundSlug: 'sapiente',
          classSubclass: 'Discendenza draconica',
          level: '5',
        },
        sorcererChoices: { divineAffinity: 'Affinità Inesistente' },
      },
    });
    expect(invalid.status()).toBe(400);

    await page.screenshot({ path: test.info().outputPath('stregone-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test('Warlock: patti, suppliche, download e tutti i 7 patroni esportano', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Warlock');
    await expect(page.locator('#classLabel')).toHaveValue('Warlock');
    await expect(page.locator('#classSubclass option')).toHaveCount(8);
    await page.locator('#characterName').fill('Warlock V2 verifica');
    await page.locator('#raceSlug').selectOption('umano');
    await page.locator('#backgroundSlug').selectOption('sapiente');
    const hexblade = await page.locator('#classSubclass option').filter({ hasText: 'Lama del Sortilegio' }).first().getAttribute('value');
    await page.locator('#classSubclass').selectOption(hexblade!);
    await page.locator('#level').fill('5');
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();

    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section.getByLabel('Dono del Patto (3° livello)')).toBeVisible();
    await section.getByLabel('Dono del Patto (3° livello)').selectOption('Patto della Lama');
    await expect(section.getByLabel('Arma del Sortilegio (usa Carisma per TpC e danni)')).toBeVisible();

    const pending = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const download = await pending;
    expect(await download.failure()).toBeNull();
    await download.saveAs(test.info().outputPath('warlock-lama-sortilegio-v2.pdf'));

    const patrons = [
      'Il Signore Fatato',
      "L'Immondo",
      'Il Grande Antico',
      'Il Celestiale',
      'La Lama del Sortilegio',
      'Il Genio',
      "L'Insondabile",
    ];

    for (const sub of patrons) {
      const response = await page.request.post('/api/sheet-pdf-v2', {
        data: {
          input: {
            classLabel: 'Warlock',
            characterName: sub,
            raceSlug: 'umano',
            backgroundSlug: 'sapiente',
            classSubclass: sub,
            level: '14',
          },
          warlockChoices: {
            pactBoon: 'Patto della Lama',
            invocations: ['Deflagrazione Agonizzante', 'Armatura delle Ombre', 'Lama Assetata'],
            genieKind: 'Dao',
          },
        },
      });
      expect(response.status(), sub + ': ' + (response.status() !== 200 ? await response.text() : '')).toBe(200);
      expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-');
    }

    const invalid = await page.request.post('/api/sheet-pdf-v2', {
      data: {
        input: {
          classLabel: 'Warlock',
          characterName: 'Test',
          raceSlug: 'umano',
          backgroundSlug: 'sapiente',
          classSubclass: 'La Lama del Sortilegio',
          level: '5',
        },
        warlockChoices: { genieKind: 'Elemento Inesistente' as any },
      },
    });
    expect(invalid.status()).toBe(400);

    await page.screenshot({ path: test.info().outputPath('warlock-v2-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  });

  test('Artefice: il motore propone infusioni e oggetti, le scelte si modificano e tutte le specializzazioni esportano',async({page})=>{
    test.setTimeout(240_000);
    await page.goto('/generator-v2?classLabel=Artefice');
    await expect(page.locator('#classLabel')).toHaveValue('Artefice');await expect(page.locator('#classSubclass option')).toHaveCount(5);
    await page.locator('#characterName').fill('Artefice V2 verifica');await page.locator('#raceSlug').selectOption('umano');await page.locator('#backgroundSlug').selectOption('sapiente');
    await page.locator('#classSubclass').selectOption('Fabbro da battaglia');await page.locator('#level').fill('5');
    await page.getByRole('button',{name:'Genera Scheda',exact:true}).click();
    await expect(page.locator('#artificer-known-1')).toHaveValue('weapon');await expect(page.locator('#artificer-active-1')).toHaveValue('weapon::hammer');
    await page.locator('#artificer-known-1').selectOption('returning');await expect(page.locator('#artificer-active-1')).toHaveValue('');
    await page.locator('#artificer-active-1').selectOption('returning::hammer');await expect(page.locator('#artificer-state-1')).toHaveValue('self');
    await page.getByRole('button',{name:'Conferma e genera PDF'}).click();
    await expect(page.getByRole('region',{name:'Infusioni dell’Artefice'})).toContainText("RITORNO DELL'ARMA");
    const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Genera scheda V2',exact:true}).click();const download=await pending;expect(await download.failure()).toBeNull();await download.saveAs(test.info().outputPath('artefice-v2.pdf'));
    for(const classSubclass of ['Alchimista','Armaiolo','Artigliere','Fabbro da battaglia']){const response=await page.request.post('/api/sheet-pdf-v2',{data:{input:{classLabel:'Artefice',characterName:classSubclass,raceSlug:'umano',backgroundSlug:'sapiente',classSubclass,level:'10'}}});expect(response.status(),classSubclass+': '+(response.status()!==200?await response.text():'')).toBe(200);expect((await response.body()).subarray(0,5).toString()).toBe('%PDF-');}
    const invalid=await page.request.post('/api/sheet-pdf-v2',{data:{input:{classLabel:'Artefice',characterName:'Test',raceSlug:'umano',backgroundSlug:'sapiente',level:'2',buildOverridesJson:JSON.stringify({artificer:{known:['weapon','defense','focus','mind'],assignments:[{infusionId:'weapon',itemId:'armor',state:'self'}]}})}}});expect(invalid.status()).toBe(400);
    await page.screenshot({path:test.info().outputPath('artefice-v2-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
    // The original generator uses the same corrected engine, not a V2-only patch.
    await page.goto('/generator?classLabel=Artefice');await page.locator('#characterName').fill('Artefice V1 verifica');await page.locator('#raceSlug').selectOption('umano');await page.locator('#backgroundSlug').selectOption('sapiente');await page.locator('#level').fill('2');
    await page.getByRole('button',{name:'Genera Scheda',exact:true}).click();await expect(page.locator('#artificer-known-1')).toHaveValue('defense');await expect(page.locator('#artificer-active-1')).toHaveValue('defense::armor');await page.getByRole('button',{name:'Conferma e genera PDF'}).click();
    await expect(page.getByRole('region',{name:'Infusioni dell’Artefice'})).toContainText('DIFESA MIGLIORATA');
    const legacyPayload=JSON.parse(execFileSync(process.execPath,['--import','tsx','tests/e2e/fixtures/artificer-legacy-payload.ts'],{encoding:'utf8'}));
    const legacy=await page.request.post('/api/sheet-pdf',{data:legacyPayload});
    expect(legacy.status(),legacy.status()===200?'':await legacy.text()).toBe(200);
    const legacyBytes=await legacy.body();expect((await PDFDocument.load(legacyBytes)).getPageCount()).toBeGreaterThan(3);fs.writeFileSync(test.info().outputPath('artefice-v1.pdf'),legacyBytes);

  });

  test('endpoint rifiuta una scheda arbitraria e richieste anonime', async ({ page, playwright }) => {
    const anonymous = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
    const unauthorized = await anonymous.post('/api/sheet-pdf-v2', { data: { input: { classLabel: 'Bardo' } } });
    expect(unauthorized.status()).toBe(401); await anonymous.dispose();
    await page.goto('/generator-v2');
    if (page.url().includes('/login')) {
      const credentials = (process.env.SHEET_V2_ISOLATED_TEST ? { email: 'sheet-test@example.test', password: 'local-test-password' } : JSON.parse(fs.readFileSync('tests/e2e/.auth/credentials.json', 'utf8')).admin);
      await page.locator('#email').fill(credentials.email); await page.locator('#password').fill(credentials.password);
      await page.getByRole('button', { name: 'Entra nella Taverna' }).click(); await page.waitForURL('**/dashboard**');
    }
    const invalid = await page.request.post('/api/sheet-pdf-v2', { data: { sheet: { classLabel: 'Bardo', classFeaturesMd: 'Regola inventata' } } });
    expect(invalid.status()).toBe(400);
  });

  test('tutti i collegi dei manuali e i due stili delle Spade producono un PDF',async({page})=>{
    test.setTimeout(180_000);
    await page.goto('/generator-v2');
    if(page.url().includes('/login')){
      const credentials=JSON.parse(fs.readFileSync('tests/e2e/.auth/credentials.json','utf8')).admin;
      await page.locator('#email').fill(credentials.email);await page.locator('#password').fill(credentials.password);
      await page.getByRole('button',{name:'Entra nella Taverna'}).click();await page.waitForURL('**/dashboard**');
    }
    for(const college of ['Collegio del Valore','Collegio dei Sussurri',"Collegio dell'Incanto",'Collegio delle Spade',"Collegio dell'Eloquenza",'Collegio della Creazione','Collegio degli Spiriti']){
      for(const fightingStyle of college==='Collegio delle Spade'?['Duellare','Combattere con Due Armi']:[undefined]){
      const response=await page.request.post('/api/sheet-pdf-v2',{data:{input:{classLabel:'Bardo',characterName:college,raceSlug:'halfling',backgroundSlug:'intrattenitore',classSubclass:college,level:'6'},bonusSkills:[],...(fightingStyle?{fightingStyle}:{})}});
      expect(response.status(),college+': '+(response.status()!==200?await response.text():'')).toBe(200);
      const bytes=await response.body();expect(bytes.subarray(0,5).toString()).toBe('%PDF-');
      if(college.includes('Eloquenza')||college.includes('Creazione')||college.includes('Spiriti'))fs.writeFileSync(test.info().outputPath(college.replace(/[^a-z]/gi,'-')+'.pdf'),bytes);
      }
    }
  });

  test('Campione livello 12: due stili dal generatore, cambio esplicito a Difesa e calcoli PDF reali', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/generator-v2?classLabel=Guerriero');
    if (page.url().includes('/login')) {
      const credentials = (process.env.SHEET_V2_ISOLATED_TEST ? { email: 'sheet-test@example.test', password: 'local-test-password' } : JSON.parse(fs.readFileSync('tests/e2e/.auth/credentials.json', 'utf8')).admin);
      await page.locator('#email').fill(credentials.email);
      await page.locator('#password').fill(credentials.password);
      await page.getByRole('button', { name: 'Entra nella Taverna' }).click();
      await page.waitForURL('**/dashboard**');
      await page.goto('/generator-v2?classLabel=Guerriero');
    }
    await page.locator('#characterName').fill('Cioccolo Real Flow');
    await page.locator('#raceSlug').selectOption('tiefling');
    await page.locator('#backgroundSlug').selectOption('eremita');
    const champ = await page.locator('#classSubclass option').filter({ hasText: 'Campione' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(champ!);
    await page.locator('#level').fill('12');

    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await expect(page.locator('#fighting-style')).toBeVisible();
    await page.locator('#fighting-style').selectOption('Duellare');
    await expect(page.locator('#second-fighting-style')).toBeVisible();
    await page.locator('#second-fighting-style').selectOption('Combattere con Armi Possenti');

    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();
    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section).toBeVisible();

    // Verifica che DownloadSheetV2 abbia idratato correttamente le scelte confermate dal form
    await expect(section.locator('#v2-fighter-fighting-style')).toHaveValue('Duellare');
    await expect(section.locator('#v2-fighter-second-fighting-style')).toHaveValue('Combattere con Armi Possenti');

    // 1. Download con stili confermati: Duellare + Armi Possenti
    const pendingDl1 = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const dl1 = await pendingDl1;
    expect(await dl1.failure()).toBeNull();
    const path1 = test.info().outputPath('cioccolo-real-1.pdf');
    await dl1.saveAs(path1);

    const text1 = execFileSync('pdftotext', [path1, '-'], { encoding: 'utf8' });
    expect(text1).toContain('Duellare:');
    expect(text1).toContain('Combattere con Armi Possenti:');
    expect(text1).not.toContain('Secondo stile (');
    expect(text1).toContain('Spada lunga +9 / 1d8+5 (+2 a 1 mano)');
    expect(text1).toContain('Arco lungo +6 / 1d8+2');
    expect(text1).not.toContain('Arco lungo +9');
    expect(text1).toContain('Stile scelto: Combattere con Armi Possenti.');
    expect(text1).not.toContain('Al 10° livello, il guerriero può scegliere una seconda opzione');

    // 2. Cambio esplicito di stile nei controlli di esportazione prima del download: Difesa
    await section.locator('#v2-fighter-second-fighting-style').selectOption('Difesa');
    const pendingDl2 = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const dl2 = await pendingDl2;
    expect(await dl2.failure()).toBeNull();
    const path2 = test.info().outputPath('cioccolo-real-2-difesa.pdf');
    await dl2.saveAs(path2);

    const text2 = execFileSync('pdftotext', [path2, '-'], { encoding: 'utf8' });
    // CA passa da 18 a 19 per Difesa (+1)
    expect(text2).toContain('19');
    expect(text2).toContain('Duellare:');
    expect(text2).toContain('Difesa:');
    expect(text2).toContain('Stile scelto: Difesa.');
  });

  test('Bardo della Sapienza reale: competenze ordinarie e tre bonus separate e download verificato', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/generator-v2?classLabel=Bardo');
    if (page.url().includes('/login')) {
      const credentials = (process.env.SHEET_V2_ISOLATED_TEST ? { email: 'sheet-test@example.test', password: 'local-test-password' } : JSON.parse(fs.readFileSync('tests/e2e/.auth/credentials.json', 'utf8')).admin);
      await page.locator('#email').fill(credentials.email);
      await page.locator('#password').fill(credentials.password);
      await page.getByRole('button', { name: 'Entra nella Taverna' }).click();
      await page.waitForURL('**/dashboard**');
      await page.goto('/generator-v2?classLabel=Bardo');
    }
    await page.locator('#characterName').fill('Lyra Real Flow');
    await page.locator('#raceSlug').selectOption('halfling');
    await page.locator('#backgroundSlug').selectOption('intrattenitore');
    const loreOpt = await page.locator('#classSubclass option').filter({ hasText: 'Collegio della Sapienza' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(loreOpt!);
    await page.locator('#level').fill('5');

    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();

    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section).toBeVisible();

    const fieldset = section.locator('fieldset').filter({ hasText: 'Collegio della Sapienza: scegli tre competenze aggiuntive' });
    await expect(fieldset).toBeVisible();
    await expect(fieldset.getByRole('checkbox', { checked: true })).toHaveCount(3);

    // Cambio esplicito di una competenza bonus
    const firstChecked = fieldset.getByRole('checkbox', { checked: true }).first();
    await firstChecked.uncheck();
    await expect(section.getByRole('button', { name: 'Genera scheda V2', exact: true })).toBeDisabled();

    const firstUnchecked = fieldset.getByRole('checkbox', { checked: false }).first();
    await firstUnchecked.check();
    await expect(section.getByRole('button', { name: 'Genera scheda V2', exact: true })).toBeEnabled();

    const pendingDl = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const dl = await pendingDl;
    expect(await dl.failure()).toBeNull();

    const dest = test.info().outputPath('bardo-sapienza-real.pdf');
    await dl.saveAs(dest);
    const pdfDoc = await PDFDocument.load(fs.readFileSync(dest));
    expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(2);

    const text = execFileSync('pdftotext', [dest, '-'], { encoding: 'utf8' });
    expect(text).toContain('Collegio della Sapienza');
    expect(text).toContain('Ispirazione Bardica');
  });

  test('Ladro Lama Spirituale (Ervin Vane): selezione armi, rimozione, versatile e verifica PDF scaricato', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/generator-v2?classLabel=Ladro');
    if (page.url().includes('/login')) {
      const credentials = (process.env.SHEET_V2_ISOLATED_TEST ? { email: 'sheet-test@example.test', password: 'local-test-password' } : JSON.parse(fs.readFileSync('tests/e2e/.auth/credentials.json', 'utf8')).admin);
      await page.locator('#email').fill(credentials.email);
      await page.locator('#password').fill(credentials.password);
      await page.getByRole('button', { name: 'Entra nella Taverna' }).click();
      await page.waitForURL('**/dashboard**');
      await page.goto('/generator-v2?classLabel=Ladro');
    }
    await page.locator('#characterName').fill('Ervin Vane Browser Test');
    await page.locator('#raceSlug').selectOption('mezzelfo');
    await page.locator('#backgroundSlug').selectOption('criminale');
    const soulknifeOpt = await page.locator('#classSubclass option').filter({ hasText: 'Lama Spirituale' }).getAttribute('value');
    await page.locator('#classSubclass').selectOption(soulknifeOpt!);
    await page.locator('#level').fill('5');

    // 1. Submit initial form to reach choices phase
    await page.getByRole('button', { name: 'Genera Scheda', exact: true }).click();
    await expect(page.getByText('Armi in dotazione')).toBeVisible();

    // 2. Default weapons for Ladro: Stocco and Arco corto
    await expect(page.locator('span.font-semibold.text-barber-gold', { hasText: 'Stocco' })).toBeVisible();
    await expect(page.locator('span.font-semibold.text-barber-gold', { hasText: 'Arco corto' })).toBeVisible();

    // 3. Remove Arco corto
    const removeButtons = page.getByRole('button', { name: 'Rimuovi' });
    await removeButtons.last().click();
    await expect(page.locator('span.font-semibold.text-barber-gold', { hasText: 'Arco corto' })).not.toBeVisible();

    // 4. Add Dardo from catalog
    await page.locator('#add-weapon-select').selectOption('dardo');
    await page.getByRole('button', { name: '+ Aggiungi arma' }).click();
    await expect(page.locator('span.font-semibold.text-barber-gold', { hasText: 'Dardo' })).toBeVisible();

    // 5. Add Spada lunga (versatile) from catalog and set to 2 hands
    await page.locator('#add-weapon-select').selectOption('spada-lunga');
    await page.getByRole('button', { name: '+ Aggiungi arma' }).click();
    await expect(page.locator('span.font-semibold.text-barber-gold', { hasText: 'Spada lunga' })).toBeVisible();
    const versatileSelect = page.getByLabel('Impugnatura per Spada lunga');
    await expect(versatileSelect).toBeVisible();
    await versatileSelect.selectOption('2h');

    // 6. Confirm choices and generate
    await page.getByRole('button', { name: 'Conferma e genera PDF' }).click();

    // 7. Download PDF from Export region
    const section = page.getByRole('region', { name: 'Esportazione scheda V2' });
    await expect(section).toBeVisible();
    const pendingDl = page.waitForEvent('download');
    await section.getByRole('button', { name: 'Genera scheda V2', exact: true }).click();
    const dl = await pendingDl;
    expect(await dl.failure()).toBeNull();

    const dest = test.info().outputPath('ervin-browser-weapons-test.pdf');
    await dl.saveAs(dest);
    const pdfDoc = await PDFDocument.load(fs.readFileSync(dest));
    expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(2);

    const text = execFileSync('pdftotext', [dest, '-'], { encoding: 'utf8' });
    // Check both psychic blades
    expect(text).toContain('Lama psichica');
    expect(text).toContain('Lama psichica secondaria');
    // Check custom weapons
    expect(text).toContain('Stocco +6 / 1d8+3');
    expect(text).toContain('Dardo +6 / 1d4+3');
    expect(text).toContain('Spada lunga +2 / 1d10-1');
    // Check removed weapon is absent
    expect(text).not.toContain('Arco corto');
    // Check psionic dice
    expect(text).toContain('Energia Psionica: 6 dadi d8');
    expect(text).not.toContain('d?');
    expect(text).not.toContain('dō');
  });
});

test('Creazione PG Long: stampa bozza, salva scheda manuale e rifiuta origine errata', async ({ page, context, request }) => {
  test.skip(!process.env.SHEET_V2_ISOLATED_TEST, 'Richiede il backend locale isolato');
  test.setTimeout(120_000);
  const campaignId = '00000000-0000-4000-8000-000000000103';
  const cookie = await (await request.get('http://127.0.0.1:54449/__test/session')).json();
  await context.addCookies([{ ...cookie, url: 'http://localhost:3119', sameSite: 'Lax' }]);
  const invalid = await page.request.post('/api/character-draft-pdf', {
    data: { campaignId, sheet: { version: 1, source: 'generator' } },
  });
  expect(invalid.status()).toBe(400);
  await page.goto(`/campaigns/${campaignId}?tab=pg&openCreateCharacter=1`);
  const dialog = page.getByRole('dialog').last();
  await expect(dialog).toBeVisible();
  await page.locator('input[name=name]').fill('Alba di Vetro');
  await page.locator('#create-race').selectOption('umano');
  await page.locator('#create-class').selectOption('Guerriero');
  await page.locator('#create-background').selectOption('accolito');
  await page.locator('[name=level]').fill('5');
  const combat = dialog.locator('#create-combat');
  if (!(await combat.evaluate((el: HTMLDetailsElement) => el.open))) await combat.locator('summary').first().click();
  await dialog.locator('#armorClass').fill('19');
  await dialog.locator('#hpMax').fill('37');
  const featureSummary = dialog.locator('summary').filter({ hasText: 'Capacità a usi limitati' }).first();
  const featureOpen = await featureSummary.evaluate(el => (el.parentElement as HTMLDetailsElement).open);
  if (!featureOpen) await featureSummary.click();
  await dialog.getByRole('button', { name: /Aggiungi capacità/i }).click();
  await dialog.getByLabel('Nome capacità').fill('Riflesso di luna');
  await dialog.getByLabel('Usi massimi').fill('3');
  await dialog.getByLabel('Ricarica').selectOption('shortRest');
  await dialog.getByLabel('Descrizione').fill('Un riflesso luminoso.');
  const pending = page.waitForResponse(r => r.url().includes('/api/character-draft-pdf') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: /Genera PDF/i }).click();
  const pdf = await pending;
  expect(pdf.status()).toBe(200);
  await dialog.locator('#armorClass').fill('21');
  const attachments = dialog.locator('#create-attachments');
  await expect(attachments.getByText('PDF superato', { exact: true })).toBeVisible();
  await expect(attachments.locator('summary')).toContainText('PDF da aggiornare');
  const regenerated = page.waitForResponse(r => r.url().includes('/api/character-draft-pdf') && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: /Rigenera PDF|Genera PDF/i }).click();
  expect((await regenerated).status()).toBe(200);
  await expect(attachments.getByText('PDF allegato', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: /^Crea personaggio$/i }).click();
  await expect.poll(async () => {
    const data = await (await request.get('http://127.0.0.1:54449/__test/saved-sheet')).json();
    return data.insert?.name;
  }).toBe('Alba di Vetro');
  const { insert, pdfSignature } = await (await request.get('http://127.0.0.1:54449/__test/saved-sheet')).json();
  expect(pdfSignature).toBe('%PDF-');
  expect(insert).toMatchObject({
    campaign_id: campaignId, armor_class: 21, hit_points: 37, level: 5,
    rules_snapshot: { character_sheet: { version: 1, source: 'manual', characterName: 'Alba di Vetro' }, max_hp: 37 },
  });
  expect(insert.rules_snapshot.features).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Riflesso di luna', usesMax: 3, usesCurrent: 3, resetOn: 'shortRest' }),
  ]));
  expect(insert.sheet_file_path).toContain(campaignId);
});

test('Creazione PG One Shot: build automatica V2 e allegato conservato', async ({ page, context, request }) => {
  test.skip(!process.env.SHEET_V2_ISOLATED_TEST, 'Richiede il backend locale isolato');
  test.setTimeout(180_000);
  const campaignId = '00000000-0000-4000-8000-000000000101';
  const cookie = await (await request.get('http://127.0.0.1:54449/__test/session')).json();
  await context.addCookies([{ ...cookie, url: 'http://localhost:3119', sameSite: 'Lax' }]);
  await page.route('https://example.com/avatar.png', route => route.fulfill({ path: 'public/logo.png', contentType: 'image/png' }));
  const url = `/campaigns/${campaignId}?tab=pg&openCreateCharacter=1`;
  await page.goto(url);
  const dialog = page.getByRole('dialog').last();
  await expect(dialog).toBeVisible();
  await dialog.locator('input[name=name]').fill('Arianna della Vita');
  await dialog.locator('#create-race').selectOption('umano');
  await dialog.locator('#create-class').selectOption('Chierico');
  await dialog.locator('#create-subclass').fill('Dominio della Vita');
  await dialog.locator('#create-background').selectOption('accolito');
  await dialog.locator('#char-level').fill('5');
  await dialog.getByRole('button', { name: /Completa automaticamente/i }).click();
  const combat = dialog.locator('#create-combat');
  if (!(await combat.evaluate((el: HTMLDetailsElement) => el.open))) await combat.locator('summary').first().click();
  await expect(dialog.locator('#armorClass')).toHaveValue(/^\d+$/, { timeout: 90_000 });
  const attachments = dialog.locator('#create-attachments');
  if (!(await attachments.evaluate((el: HTMLDetailsElement) => el.open))) await attachments.locator('summary').first().click();
  const avatar = dialog.locator('input[type=file][name=image]');
  await avatar.setInputFiles('public/logo.png');
  await expect.poll(() => avatar.evaluate((el: HTMLInputElement) => el.files?.length ?? 0)).toBe(1);
  const pending = page.waitForResponse(r => r.url().includes('/api/sheet-pdf-v2') && r.request().method() === 'POST', { timeout: 90_000 });
  await dialog.getByRole('button', { name: /Genera PDF/i }).click();
  const pdf = await pending;
  expect(pdf.status(), pdf.status() === 200 ? '' : await pdf.text()).toBe(200);
  await expect(dialog.getByText('PDF allegato', { exact: true })).toBeVisible();
  const downloadPending = page.waitForEvent('download');
  await dialog.getByRole('link', { name: 'Scarica', exact: true }).click();
  const download = await downloadPending;
  const destination = test.info().outputPath('one-shot-created.pdf');
  await download.saveAs(destination);
  expect(fs.readFileSync(destination).subarray(0, 5).toString()).toBe('%PDF-');
  expect(await avatar.evaluate((el: HTMLInputElement) => el.files?.length)).toBe(1);
  await expect(page).toHaveURL(new RegExp(`/campaigns/${campaignId}\\?tab=pg&openCreateCharacter=1$`));
  // Save with a URL so the isolated test never uploads an image to Telegram.
  await dialog.getByRole('tab', { name: 'Incolla URL' }).click();
  await dialog.getByPlaceholder('https://... o link Google Drive').fill('https://example.com/avatar.png');
  await dialog.getByRole('button', { name: /^Crea personaggio$/i }).click();
  await expect.poll(async () => {
    const data = await (await request.get('http://127.0.0.1:54449/__test/saved-sheet')).json();
    return data.insert?.name;
  }, { timeout: 30_000 }).toBe('Arianna della Vita');
  const { insert, pdfSignature } = await (await request.get('http://127.0.0.1:54449/__test/saved-sheet')).json();
  expect(pdfSignature).toBe('%PDF-');
  expect(insert.sheet_file_path).toContain(campaignId);
  expect(insert.rules_snapshot.character_sheet).toMatchObject({
    source: 'generator', classLabel: 'Chierico', classSubclass: 'Dominio della Vita', level: 5,
    spells: expect.arrayContaining([expect.objectContaining({ name: expect.any(String) })]),
  });
});

test('Quest: un clic genera il PDF classico nella finestra', async ({ page, context, request }) => {
  test.skip(!process.env.SHEET_V2_ISOLATED_TEST, 'Richiede il backend locale isolato');
  test.setTimeout(180_000);
  const campaignId = '00000000-0000-4000-8000-000000000104';
  const cookie = await (await request.get('http://127.0.0.1:54449/__test/session')).json();
  await context.addCookies([{ ...cookie, url: 'http://localhost:3119', sameSite: 'Lax' }]);
  await page.goto(`/campaigns/${campaignId}?tab=pg&openCreateCharacter=1`);
  const url = page.url();
  const dialog = page.getByRole('dialog').last();
  await expect(dialog).toBeVisible();
  await dialog.locator('input[name=name]').fill('Serena della Luce');
  await dialog.locator('#create-race').selectOption('umano');
  await dialog.locator('#create-class').selectOption('Chierico');
  await dialog.locator('#create-subclass').fill('Dominio della Vita');
  await dialog.locator('#create-background').selectOption('accolito');
  await dialog.locator('#char-level').fill('5');
  const attachments = dialog.locator('#create-attachments');
  if (!(await attachments.evaluate((el: HTMLDetailsElement) => el.open))) await attachments.locator('summary').first().click();
  await attachments.getByLabel('Formato').selectOption('classic');
  const pending = page.waitForResponse(r => r.url().endsWith('/api/sheet-pdf') && r.request().method() === 'POST', { timeout: 90_000 });
  await dialog.getByRole('button', { name: /Genera PDF/i }).click();
  const response = await pending;
  expect(response.status(), response.status() === 200 ? '' : await response.text()).toBe(200);
  await expect(attachments.getByText('PDF allegato', { exact: true })).toBeVisible();
  const downloadPending = page.waitForEvent('download');
  await attachments.getByRole('link', { name: 'Scarica', exact: true }).click();
  const download = await downloadPending;
  const destination = test.info().outputPath('quest-classic.pdf');
  await download.saveAs(destination);
  expect(fs.readFileSync(destination).subarray(0, 5).toString()).toBe('%PDF-');
  expect(page.url()).toBe(url);
  await expect(dialog).toBeVisible();
});

test.describe('Modifica PG dal registro', () => {
  test.skip(!process.env.SHEET_V2_ISOLATED_TEST, 'Richiede il backend locale isolato');
  const service = 'http://127.0.0.1:54449/__test';
  const long = '00000000-0000-4000-8000-000000000105';
  const oneShot = '00000000-0000-4000-8000-000000000106';

  test.beforeEach(async ({ context, request }) => {
    const cookie = await (await request.get(service + '/session')).json();
    await context.addCookies([{ ...cookie, url: 'http://localhost:3119', sameSite: 'Lax' }]);
  });

  async function openEditor(page: import('@playwright/test').Page, campaign: string) {
    await page.goto('/campaigns/' + campaign + '?tab=pg');
    await page.locator('[title="Modifica personaggio"]:visible').first().click();
    const dialog = page.getByRole('dialog').last();
    await expect(dialog.getByRole('heading', { name: /Modifica personaggio/i })).toBeVisible();
    await expect(dialog.locator('input[name=name]')).toHaveValue('Iris');
    const combat = dialog.locator('#create-combat');
    if (!(await combat.evaluate((el: HTMLDetailsElement) => el.open))) await combat.locator('summary').first().click();
    await expect(dialog.locator('#hpMax')).toHaveValue('38');
    return dialog;
  }

  for (const [label, campaign] of [['Long', long], ['One Shot', oneShot]] as const) {
    test(label + ' conserva risorse e assegnazione e sostituisce il PDF solo al salvataggio', async ({ page, request }) => {
      const fixture = service + '/edit/' + campaign;
      const before = (await (await request.post(fixture)).json()).character;
      const dialog = await openEditor(page, campaign);
      const url = page.url();
      await dialog.locator('#armorClass').fill('21');
      const stats = dialog.locator('summary').filter({ hasText: 'Caratteristiche e tiri salvezza' }).first();
      await stats.click();
      await dialog.getByLabel('Forza, punteggio').fill('16');
      const pending = page.waitForResponse(r => r.url().endsWith('/api/character-draft-pdf'));
      await dialog.getByRole('button', { name: /Genera PDF/i }).click();
      const response = await pending;
      expect(response.status(), response.ok() ? '' : await response.text()).toBe(200);
      const download = page.waitForEvent('download');
      await dialog.getByRole('link', { name: 'Scarica', exact: true }).click();
      const destination = test.info().outputPath('modifica.pdf');
      await (await download).saveAs(destination);
      expect(fs.readFileSync(destination).subarray(0, 5).toString()).toBe('%PDF-');
      expect(page.url()).toBe(url);
      expect(await (await request.get(fixture)).json()).toMatchObject({ writes: 0, uploads: 0, character: before });
      await dialog.getByRole('button', { name: /Salva modifiche/i }).click();
      await expect(dialog).toBeHidden({ timeout: 15000 });
      const saved = await (await request.get(fixture)).json();
      expect(saved).toMatchObject({
        writes: 1, uploads: 1,
        character: {
          id: before.id, image_url: before.image_url, assigned_to: before.assigned_to,
          current_xp: 7300, coins_gp: 17, hit_points: 9, armor_class: 21, background: before.background,
          rules_snapshot: {
            max_hp: 38, temp_hp: 4, inspiration: true, usedSpellSlots: { 1: 2 },
            features: [expect.objectContaining({ id: 'flame', usesCurrent: 1 })],
            character_sheet: {
              armorClass: 21, hpMax: 38, abilities: { str: 16, wis: 18 },
              inventory: ['Amuleto'], spells: [expect.objectContaining({ name: 'Luce' })],
            },
          },
        },
      });
      expect(saved.character.sheet_file_path).toContain(campaign + '/');
      expect(saved.character.sheet_file_path).not.toBe(before.sheet_file_path);
    });
  }

  test('Il completamento automatico richiede conferma e mantiene le risorse del PG esistente', async ({ page, request }) => {
    const fixture = service + '/edit/' + oneShot;
    await request.post(fixture);
    const dialog = await openEditor(page, oneShot);
    await dialog.getByRole('button', { name: 'Automatica', exact: true }).click();
    const complete = dialog.getByRole('button', { name: /Completa automaticamente/i });
    page.once('dialog', prompt => prompt.dismiss());
    await complete.click();
    await expect(dialog.locator('#hpMax')).toHaveValue('38');
    page.once('dialog', prompt => prompt.accept());
    await complete.click();
    await expect(dialog.locator('#create-build')).toBeVisible({ timeout: 15000 });
    await dialog.getByRole('button', { name: /Genera PDF/i }).click();
    await expect(dialog.getByRole('link', { name: 'Scarica', exact: true })).toBeVisible({ timeout: 15000 });
    await dialog.getByRole('button', { name: /Salva modifiche/i }).click();
    await expect(dialog).toBeHidden({ timeout: 15000 });
    const saved = await (await request.get(fixture)).json();
    expect(saved).toMatchObject({
      writes: 1, uploads: 1,
      character: { hit_points: 9, rules_snapshot: {
        usedSpellSlots: { 1: 2 }, features: [expect.objectContaining({ id: 'flame', usesCurrent: 1 })],
      } },
    });
    expect(saved.character.rules_snapshot.character_sheet.spells.length).toBeGreaterThan(1);
  });

  test('PF attuali e monete possono cambiare senza rigenerare la scheda o toccare i massimi', async ({ page, request }) => {
    const fixture = service + '/edit/' + long;
    const before = (await (await request.post(fixture)).json()).character;
    const dialog = await openEditor(page, long);
    await expect(dialog.getByLabel('PF attuali')).toHaveValue('9');
    await dialog.getByLabel('PF attuali').fill('0');
    await dialog.getByLabel('Oro', { exact: true }).fill('12');
    await dialog.getByLabel(/Mantieni il PDF attuale/i).check();
    await dialog.getByRole('button', { name: /Salva modifiche/i }).click();
    await expect(dialog).toBeHidden({ timeout: 15000 });
    expect(await (await request.get(fixture)).json()).toMatchObject({
      writes: 1, uploads: 0,
      character: { hit_points: 0, coins_gp: 12, sheet_file_path: before.sheet_file_path, rules_snapshot: { max_hp: 38 } },
    });
  });

  test('Il comando Long nei dettagli apre lo stesso editor. Annulla non sostituisce il PDF', async ({ page, request }) => {
    const fixture = service + '/edit/' + long;
    const before = await (await request.post(fixture)).json();
    await page.goto('/campaigns/' + long + '?tab=pg');
    await page.locator('[title="Dettagli personaggio"]:visible').first().click();
    await page.getByRole('button', { name: /Compila .*modifica scheda Long/i }).click();
    const dialog = page.getByRole('dialog').filter({ has: page.locator('#create-combat') });
    await expect(dialog.getByRole('heading', { name: /Modifica personaggio/i })).toBeVisible();
    await dialog.locator('input[name=name]').fill('Bozza da annullare');
    await dialog.getByRole('button', { name: /Genera PDF/i }).click();
    await expect(dialog.getByRole('link', { name: 'Scarica', exact: true })).toBeVisible({ timeout: 15000 });
    await dialog.getByRole('button', { name: 'Annulla', exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(await (await request.get(fixture)).json()).toEqual(before);
  });

  for (const kind of ['legacy', 'recovered']) {
    test('Long ' + kind + ' conserva il PDF esistente e i dati precedenti al cambio di nome', async ({ page, request }) => {
      const fixture = service + '/edit/' + long;
      const before = (await (await request.post(fixture + '?' + kind)).json()).character;
      const dialog = await openEditor(page, long);
      await dialog.locator('input[name=name]').fill('Iris del Porto');
      await dialog.getByLabel(/Mantieni il PDF attuale/i).check();
      await dialog.getByRole('button', { name: /Salva modifiche/i }).click();
      await expect(dialog).toBeHidden({ timeout: 15000 });
      const saved = await (await request.get(fixture)).json();
      expect(saved).toMatchObject({
        writes: 1, uploads: 0,
        character: {
          name: 'Iris del Porto', level: 5, sheet_file_path: before.sheet_file_path,
          hit_points: 9, image_url: before.image_url, rules_snapshot: { max_hp: 38, temp_hp: 4 },
        },
      });
      if (kind === 'recovered') {
        expect(saved.character.rules_snapshot.character_sheet).toMatchObject({ source: 'recovered', level: 2 });
      }
    });
  }

  test('Una modifica concorrente dei PF protegge la versione salvata e lascia aperta la bozza', async ({ page, request }) => {
    const fixture = service + '/edit/' + long;
    await request.post(fixture);
    const dialog = await openEditor(page, long);
    await dialog.locator('#armorClass').fill('23');
    await dialog.getByLabel(/Mantieni il PDF attuale/i).check();
    await request.patch(fixture);
    await dialog.getByRole('button', { name: /Salva modifiche/i }).click();
    await expect(page.locator('[data-sonner-toast]').first()).toContainText(/aggiornat|dispositivo|conflitto|ricarica/i);
    await expect(dialog.locator('#armorClass')).toHaveValue('23');
    expect(await (await request.get(fixture)).json()).toMatchObject({ writes: 0, uploads: 0, character: { hit_points: 5, armor_class: 18 } });
  });
});
