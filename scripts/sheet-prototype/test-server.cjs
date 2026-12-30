// Isolated browser-test backend. Never loaded by the application or deployment.
const http = require('node:http');
const { spawn } = require('node:child_process');
const port = 54449;
const user = { id: '00000000-0000-4000-8000-000000000099', aud: 'authenticated', role: 'authenticated', email: 'sheet-test@example.test', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const enc = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const token = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now()/1000)+3600, iat: Math.floor(Date.now()/1000) })}.local-test-signature`;
const session = { access_token: token, refresh_token: 'local-refresh-token', expires_in: 3600, expires_at: Math.floor(Date.now()/1000)+3600, token_type: 'bearer', user };
const saveCampaignId = '00000000-0000-4000-8000-000000000101';
const saveCharacterId = '00000000-0000-4000-8000-000000000102';
const saveFixture = { pdfSignature: null, update: null };
// Mutable rows for the edit flow. Each case starts with a partly spent character.
const editRows = new Map();
function resetEditRow(campaignId, format) {
  const id = campaignId.replace(/1(\d\d)$/, '2$1');
  const character = {
    id, campaign_id: campaignId, name: 'Iris', image_url: '/logo.png',
    character_class: 'Chierico', class_subclass: 'Dominio della Vita', level: 5,
    armor_class: 18, hit_points: 9, current_xp: 7300, coins_gp: 17,
    race_slug: 'umano', background_slug: 'accolito', background: 'Custode del porto',
    assigned_to: '00000000-0000-4000-8000-000000000098',
    sheet_file_path: campaignId + '/original.pdf',
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z',
    rules_snapshot: {
      max_hp: 38, temp_hp: 4, inspiration: true, usedSpellSlots: { 1: 2 },
      features: [{ id: 'flame', name: 'Fiamma', description: 'Luce', source: 'class', usesMax: 3, usesCurrent: 1, resetOn: 'shortRest' }],
      character_sheet: {
        version: 1, source: format === 'long' ? 'manual' : 'generator',
        characterName: 'Iris', classLabel: 'Chierico', classSubclass: 'Dominio della Vita',
        raceLabel: 'Umano', backgroundLabel: 'Accolito', level: 5, hpMax: 38, armorClass: 18,
        abilities: { str: 13, dex: 12, con: 14, int: 10, wis: 18, cha: 11 },
        inventory: ['Amuleto'], spells: [{ name: 'Luce', level: 0, summary: 'Illumina' }],
      },
    },
  };
  editRows.set(campaignId, { format, character, writes: 0, uploads: 0 });
}
const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', 'http://localhost:3119');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info, x-supabase-api-version');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  const editId = url.pathname.match(/^\/__test\/edit\/(00000000-0000-4000-8000-00000000010[56])$/)?.[1];
  if (editId) {
    if (req.method === 'POST') {
      resetEditRow(editId, editId.endsWith('105') ? 'long' : 'oneshot');
      const { character } = editRows.get(editId);
      if (url.searchParams.has('legacy')) delete character.rules_snapshot.character_sheet;
      if (url.searchParams.has('recovered')) {
        Object.assign(character.rules_snapshot.character_sheet, { source: 'recovered', level: 2 });
      }
    }
    const state = editRows.get(editId);
    if (req.method === 'PATCH' && state) {
      state.character.hit_points = 5;
      state.character.updated_at = '2026-01-03T00:00:00Z';
    }
    res.end(JSON.stringify(state ?? null)); return;
  }
  const filterId = url.searchParams.get('id')?.slice(3);
  const edit = editRows.get(url.searchParams.get('campaign_id')?.slice(3) ?? filterId)
    ?? [...editRows.values()].find(s => s.character.id === filterId);
  if (edit && url.pathname === '/rest/v1/campaigns') {
    const row = { id: edit.character.campaign_id, name: 'Prova modifica', type: edit.format, is_public: true };
    res.end(JSON.stringify(req.headers.accept?.includes('object') ? row : [row])); return;
  }
  if (edit && url.pathname === '/rest/v1/campaign_characters' && ['GET', 'PATCH'].includes(req.method)) {
    if (req.method === 'PATCH') {
      if (url.searchParams.get('updated_at') !== 'eq.' + edit.character.updated_at) {
        res.end('[]'); return;
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      Object.assign(edit.character, JSON.parse(Buffer.concat(chunks).toString()));
      edit.writes++;
    }
    res.end(JSON.stringify(req.headers.accept?.includes('object') ? edit.character : [edit.character])); return;
  }
  if (url.pathname.startsWith('/storage/v1/object/sign/')) {
    res.end(JSON.stringify({ signedURL: '/object/sign/original.pdf?token=test' })); return;
  }
  if (url.pathname === '/rest/v1/campaigns' && /(?:103|104)$/.test(url.searchParams.get('id') ?? '')) {
    const isLong = url.searchParams.get('id').endsWith('103');
    const row = { id: url.searchParams.get('id').slice(3), name: isLong ? 'Prova Long' : 'Prova Quest', type: isLong ? 'long' : 'quest', is_long_campaign: isLong, is_public: true };
    res.end(JSON.stringify(String(req.headers.accept).includes('object') ? row : [row]));
    return;
  }
  if (req.method === 'POST' && url.pathname === '/rest/v1/campaign_characters') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    saveFixture.insert = { id: saveCharacterId, ...JSON.parse(Buffer.concat(chunks).toString()) };
    res.end(JSON.stringify(saveFixture.insert));
    return;
  }
  if (req.method === 'POST' && url.pathname.startsWith('/storage/v1/object/')) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let bytes = Buffer.concat(chunks);
    if (req.headers['content-type']?.includes('multipart/form-data')) {
      try {
        const form = await new Response(bytes, { headers: { 'content-type': req.headers['content-type'] } }).formData();
        const file = [...form.values()].find(value => typeof value !== 'string');
        if (!file) throw new Error('File mancante');
        bytes = Buffer.from(await file.arrayBuffer());
      } catch {
        res.writeHead(400); res.end(JSON.stringify({ error: 'Multipart non valido' })); return;
      }
    }
    if (url.pathname.includes('character_sheets')) saveFixture.pdfSignature = bytes.subarray(0, 5).toString();
    for (const [campaign, state] of editRows) {
      if (url.pathname.includes('/' + campaign + '/') && bytes.subarray(0, 5).toString() === '%PDF-') state.uploads++;
    }
    res.end(JSON.stringify({ Key: url.pathname.slice('/storage/v1/object/'.length) }));
    return;
  }
  if(url.pathname==='/__test/session'){
    res.end(JSON.stringify({name:'sb-127-auth-token',value:'base64-'+Buffer.from(JSON.stringify(session)).toString('base64url')}));return;
  }
  if(url.pathname==='/auth/v1/user'){
    if(!req.headers.authorization?.includes(token)){res.writeHead(401);res.end(JSON.stringify({message:'No test session'}));return;}
    res.end(JSON.stringify(user));return;
  }
  if(url.pathname==='/auth/v1/token'){res.end(JSON.stringify(session));return;}
  if(url.pathname==='/rest/v1/profiles'){
    const profile={id:user.id,role:'gm',first_name:'Bardo',last_name:'Test',nickname:'Bardo Test',avatar_url:null};
    res.end(JSON.stringify(String(req.headers.accept).includes('object')?profile:[profile]));return;
  }
  if (url.pathname === '/__test/saved-sheet') {
    res.end(JSON.stringify(saveFixture));
    return;
  }
  if (url.pathname === '/rest/v1/campaigns' && url.searchParams.get('id') === `eq.${saveCampaignId}`) {
    const campaign = { id: saveCampaignId, name: 'Verifica PG', type: 'oneshot', ai_context: null };
    res.end(JSON.stringify(String(req.headers.accept).includes('object') ? campaign : [campaign]));
    return;
  }
  if (url.pathname === '/rest/v1/campaign_characters' && url.searchParams.get('id') === `eq.${saveCharacterId}`) {
    if (req.method === 'PATCH') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      saveFixture.update = JSON.parse(Buffer.concat(chunks).toString());
      res.end(JSON.stringify([{ id: saveCharacterId }]));
      return;
    }
    res.end(JSON.stringify({
      id: saveCharacterId, campaign_id: saveCampaignId, level: 5, sheet_file_path: null,
      rules_snapshot: null, updated_at: '2026-01-01T00:00:00Z',
    }));
    return;
  }
  if(url.pathname==='/auth/v1/logout'){res.end('{}');return;}
  res.end('[]');
});
server.listen(port,'127.0.0.1',()=>{
  const next=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-p','3119'],{stdio:'inherit',env:{...process.env,OPENROUTER_API_KEY:'',TELEGRAM_BOT_TOKEN:'',TELEGRAM_CHAT_ID:'',NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${port}`,NEXT_PUBLIC_SUPABASE_ANON_KEY:token,SUPABASE_SERVICE_ROLE_KEY:'unused-local-test-key'}});
  const stop=()=>{next.kill('SIGTERM');server.close();};
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
  next.on('exit',code=>{server.close();process.exitCode=code??0;});
});
