const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'); const assert=require('node:assert/strict');
const root=process.cwd();
require('tsx/cjs');
const { getTavernLife } = require('../mobile/src/lib/tavern-life.ts');
const { normalizeTamagotchiState } = require('../mobile/src/lib/character-tamagotchi.ts');

async function verifyWhisperReadState(db, { player, gm, foreign, campaign }) {
  const other = '20000000-0000-0000-0000-000000000002';
  await db.exec('RESET ROLE');
  await db.query('INSERT INTO campaigns(id,gm_id) VALUES ($1,$2)', [other, gm]);
  const send = async (targetCampaign, recipient) => (await db.query(
    "INSERT INTO secret_whispers(campaign_id,sender_id,receiver_id,message,read_at) VALUES ($1,$2,$3,'test',now()) RETURNING id",
    [targetCampaign, gm, recipient]
  )).rows[0].id;
  const first = await send(campaign, player);
  const second = await send(other, player);
  await send(other, foreign);
  const login = async actor => {
    await db.exec('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [actor]);
    await db.exec('SET ROLE authenticated');
  };
  const count = async () => (await db.query('SELECT whisper_unread_count() AS n')).rows[0].n;
  const read = async id => (await db.query(
    'UPDATE secret_whispers SET read_at=now() WHERE id=$1 RETURNING id', [id]
  )).rows.length;
  const badge = async id => (await db.query(
    'SELECT mobile_whisper_push_count(id) AS n FROM mobile_push_jobs WHERE source_id=$1', [id]
  )).rows[0].n;
  await login(gm);
  assert.equal(await count(), 0);
  assert.equal(await read(first), 0);
  await login(player);
  assert.equal(await count(), 2);
  await assert.rejects(() => db.query("UPDATE secret_whispers SET message='changed'"));
  await assert.rejects(() => db.query('SELECT mobile_whisper_push_count(1)'));
  await db.exec('RESET ROLE; SET ROLE service_role');
  assert.equal(await badge(first), 2);
  await login(player);
  assert.equal(await read(first), 1);
  assert.equal(await read(first), 0);
  assert.equal(await count(), 1);
  await db.exec('RESET ROLE; SET ROLE service_role');
  assert.equal(await badge(first), null);
  assert.equal(await badge(second), 1);
  await login(player);
  assert.equal(await read(second), 1);
  assert.equal(await count(), 0);
  await login(foreign);
  assert.equal(await count(), 1);
  await db.exec('RESET ROLE; SET ROLE service_role');
}

async function verifyWhisperAssignments(db, { player, gm, foreign }) {
  await db.exec('RESET ROLE');
  await db.exec("ALTER TABLE campaign_characters ADD COLUMN created_at timestamptz DEFAULT now()");
  await db.exec("ALTER TABLE profiles ADD COLUMN role text DEFAULT 'player'");
  await db.query("UPDATE profiles SET role='gm' WHERE id=$1", [gm]);
  await db.exec(fs.readFileSync(root + '/supabase/migrations/20261231092953_whisper_assignment.sql', 'utf8'));
  const login = async actor => {
    await db.exec('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [actor]);
    await db.exec('SET ROLE authenticated');
  };
  const send = (campaign, sender, receiver) => db.query(
    "INSERT INTO secret_whispers(campaign_id,sender_id,receiver_id,message) VALUES ($1,$2,$3,'test') RETURNING id",
    [campaign, sender, receiver],
  );
  const read = async campaign => (await db.query(
    "SELECT id, archived_at FROM secret_whispers WHERE campaign_id=$1", [campaign],
  )).rows;
  for (const type of ['oneshot', 'quest', 'long']) {
    await db.exec('RESET ROLE');
    const campaign = (await db.query("INSERT INTO campaigns(id,gm_id,type) VALUES (gen_random_uuid(),$1,$2) RETURNING id", [gm,type])).rows[0].id;
    const pg = (await db.query("INSERT INTO campaign_characters(id,campaign_id,name) VALUES (gen_random_uuid(),$1,'PG') RETURNING id", [campaign])).rows[0].id;
    await login(player);
    await assert.rejects(() => send(campaign, player, gm), /PG assegnato/);
    await db.exec('RESET ROLE');
    await db.query('UPDATE campaign_characters SET assigned_to=$1 WHERE id=$2', [player,pg]);
    await login(player);
    await send(campaign, player, gm);
    await login(gm);
    const delivered = await send(campaign, gm, player);
    assert.equal((await read(campaign)).length, 2);
    if (type === 'long') continue;
    await db.exec('RESET ROLE');
    await db.query('UPDATE campaign_characters SET assigned_to=NULL WHERE id=$1', [pg]);
    await login(player);
    assert.deepEqual(await read(campaign), []);
    await login(gm);
    const archived = await read(campaign);
    assert.equal(archived.length, 2);
    assert.ok(archived.every(row => row.archived_at));
    assert.equal((await db.query('SELECT whisper_unread_count() n')).rows[0].n, 0);
    await db.exec('RESET ROLE; SET ROLE service_role');
    const jobs = await db.query("SELECT id FROM mobile_push_jobs WHERE source_id=$1", [delivered.rows[0].id]);
    assert.ok(jobs.rows.length > 0);
    for (const job of jobs.rows) {
      const badge = await db.query("SELECT mobile_whisper_push_count($1) n", [job.id]);
      assert.equal(badge.rows[0].n, null);
    }
    await login(gm);
    await assert.rejects(() => send(campaign, gm, player), /PG assegnato/);
    await db.exec('RESET ROLE');
    await db.query("UPDATE profiles SET role='admin' WHERE id=$1", [foreign]);
    await login(foreign);
    assert.equal((await read(campaign)).length, 2);
    await db.exec('RESET ROLE');
    await db.query("UPDATE profiles SET role='player' WHERE id=$1", [foreign]);
    await db.query("UPDATE campaign_characters SET assigned_to=$1 WHERE id=$2", [foreign, pg]);
    await login(foreign);
    assert.deepEqual(await read(campaign), []);
    await login(gm);
    assert.equal((await read(campaign)).length, type === 'quest' ? 2 : 0);
    if (type === 'quest') {
      await send(campaign, gm, foreign);
      await db.exec('RESET ROLE');
      await db.query("UPDATE campaigns SET concluded_at=now() WHERE id=$1", [campaign]);
      assert.deepEqual(await read(campaign), []);
    }
  }
}

async function verifyCharacterDeletion(db, { player, gm }) {
  await db.exec('RESET ROLE');
  await db.exec(fs.readFileSync(root + '/supabase/migrations/20270101100000_character_delete_whispers.sql', 'utf8'));
  // Lo schema reale elimina a cascata i PG insieme alla campagna.
  await db.exec('ALTER TABLE campaign_characters DROP CONSTRAINT campaign_characters_campaign_id_fkey, ADD CONSTRAINT campaign_characters_campaign_id_fkey FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE');
  const create = async type => {
    const campaign = (await db.query("INSERT INTO campaigns(id,gm_id,type) VALUES (gen_random_uuid(),$1,$2) RETURNING id", [gm,type])).rows[0].id;
    const pg = (await db.query("INSERT INTO campaign_characters(id,campaign_id,assigned_to,name) VALUES (gen_random_uuid(),$1,$2,'PG') RETURNING id", [campaign,player])).rows[0].id;
    return { campaign, pg };
  };
  for (const type of ['long', 'quest', 'oneshot']) {
    const { campaign, pg } = await create(type);
    for (const [sender, receiver] of [[gm, player], [player, gm]]) {
      await db.query("INSERT INTO secret_whispers(campaign_id,sender_id,receiver_id,message) VALUES ($1,$2,$3,'test')", [campaign,sender,receiver]);
    }
    await db.query("INSERT INTO tavern_score_events(character_id,campaign_id,player_id,mutation_id,points,source) VALUES ($1,$2,$3,'delete',1,'action')", [pg,campaign,player]);
    assert.equal((await db.query('DELETE FROM campaign_characters WHERE id=$1 RETURNING id', [pg])).rows.length, 1);
    assert.equal((await db.query('SELECT id FROM campaign_characters WHERE id=$1', [pg])).rows.length, 0);
    assert.equal((await db.query('SELECT id FROM tavern_score_events WHERE character_id=$1', [pg])).rows.length, 0);
    const whispers = (await db.query('SELECT character_id, archived_at FROM secret_whispers WHERE campaign_id=$1', [campaign])).rows;
    assert.equal(whispers.length, 2);
    assert.ok(whispers.every(row => row.character_id === null && Boolean(row.archived_at) === (type !== 'long')));
    const doomed = await create(type);
    await db.query('DELETE FROM campaigns WHERE id=$1', [doomed.campaign]);
    assert.equal((await db.query('SELECT id FROM campaign_characters WHERE campaign_id=$1', [doomed.campaign])).rows.length, 0);
  }
}

async function verifyTavern(db, { player, foreign, campaign }) {
  const character = '50000000-0000-0000-0000-000000000001';
  await db.query('INSERT INTO campaign_characters(id,campaign_id,assigned_to,name) VALUES ($1,$2,$3,$4)',
    [character, campaign, player, 'PG Taverna']);
  await db.exec('SET ROLE authenticated');
  await assert.rejects(() => db.query('SELECT * FROM tavern_score_events'));
  await assert.rejects(() => db.query(`SELECT * FROM apply_tavern_score_mutation($1,$2,0,'{}','forbidden',24,'action')`,
    [character, player]));
  await assert.rejects(() => db.query('UPDATE campaign_characters SET tavern_score = 400 WHERE id=$1', [character]));
  await assert.rejects(() => db.query("UPDATE campaign_characters SET tamagotchi_state = '{\"lastUpdatedAt\":\"2026-01-01T00:00:00Z\"}' WHERE id=$1", [character]));
  await db.query('UPDATE campaign_characters SET name=$1 WHERE id=$2', ['PG Taverna', character]);
  await db.exec('RESET ROLE; SET ROLE service_role');

  const applyPoints = async (version, mutationId, actor = player) => (await db.query(
    `SELECT applied, duplicate, tavern_score::int, points_awarded
     FROM apply_tavern_score_mutation($1,$2,$3,$4,$5,24,'care_game_reward')`,
    [character, actor, version, { stateVersion: version + 1, hunger: 100 }, mutationId]
  )).rows[0];

  assert.deepEqual(await applyPoints(0, 'cook-first'), { applied: true, duplicate: false, tavern_score: 24, points_awarded: 24 });
  assert.deepEqual(await applyPoints(0, 'cook-first'), { applied: false, duplicate: true, tavern_score: 24, points_awarded: 24 });
  assert.equal((await applyPoints(0, 'stale-other-device')).applied, false);
  assert.equal((await applyPoints(1, 'wrong-owner', foreign)).applied, false);
  for (let version = 1; version < 13; version += 1) {
    assert.equal((await applyPoints(version, `cook-${version}`)).applied, true);
  }
  const score = (await db.query(
    'SELECT tavern_score::int, tamagotchi_state FROM campaign_characters WHERE id=$1', [character]
  )).rows[0];
  assert.equal(score.tavern_score, 312);
  assert.equal(score.tamagotchi_state.tavernRewardUnlocked, true);
  assert.equal((await db.query('SELECT sum(points)::int AS total FROM tavern_score_events')).rows[0].total, 312);

  await db.query('UPDATE mobile_push_devices SET needs=true WHERE user_id=$1', [player]);
  const updateBars = async (energy, lastUpdatedAt) => db.query(
    'UPDATE campaign_characters SET tamagotchi_state = tamagotchi_state || $2::jsonb WHERE id=$1',
    [character, { hunger: 100, energy, happiness: 100, hygiene: 100, lastUpdatedAt }]
  );
  const claimNeeds = async () => (await db.query(
    "SELECT id, stat FROM claim_mobile_push_jobs(50) WHERE kind='tamagotchi_need' ORDER BY stat"
  )).rows;
  const eligible = async (job) => (await db.query('SELECT mobile_push_job_is_eligible($1) AS ok', [job.id])).rows[0].ok;

  await updateBars(100, new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString());
  const initialAlerts = await claimNeeds();
  assert.deepEqual(initialAlerts.map(job => job.stat), ['energy', 'happiness', 'hunger', 'hygiene']);
  for (const job of initialAlerts) assert.equal(await eligible(job), true);
  assert.equal((await claimNeeds()).length, 0);
  await db.query("UPDATE mobile_push_jobs SET created_at=now()-interval '8 days' WHERE kind='tamagotchi_need' AND stat='hunger'");
  assert.equal((await claimNeeds()).length, 0);
  assert.equal((await claimNeeds()).length, 0, 'retention cleanup cannot reissue an unchanged need episode');

  const energyAlert = initialAlerts[0];
  await updateBars(40, new Date().toISOString());
  assert.equal(await eligible(energyAlert), false);
  await updateBars(40, new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString());
  const secondEpisode = await claimNeeds();
  assert.deepEqual(secondEpisode.map(job => job.stat), ['energy']);
  assert.equal(await eligible(secondEpisode[0]), true);
  assert.equal(await eligible(energyAlert), false);
  await db.query('UPDATE mobile_push_devices SET needs=false WHERE user_id=$1', [player]);
  assert.equal(await eligible(secondEpisode[0]), false);
  await db.query('UPDATE mobile_push_devices SET needs=true WHERE user_id=$1', [player]);
  await db.query('DELETE FROM campaign_members WHERE campaign_id=$1 AND player_id=$2', [campaign, player]);
  assert.equal(await eligible(secondEpisode[0]), false);
  await db.query('INSERT INTO campaign_members VALUES ($1,$2)', [campaign, player]);
  await updateBars(100, '2026-99-99T12:00:00Z');
  assert.equal((await claimNeeds()).length, 0);

  await verifyTavernDeath(db, { player, campaign, character });
}

async function verifyTavernDeath(db, { player, campaign, character }) {
  const HOUR = 60 * 60 * 1000;
  const ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
  // Replaces the whole state, so no field leaks from one case to the next.
  const setState = (state) => db.query('UPDATE campaign_characters SET tamagotchi_state = $2::jsonb WHERE id=$1',
    [character, JSON.stringify(state)]);
  const empty = (extra) => ({ hunger: 0, energy: 0, happiness: 0, hygiene: 0, ...extra });
  const setActive = async (since) => {
    await db.exec('RESET ROLE');
    await db.query('UPDATE tavern_settings SET death_active_since=$1', [since]);
    await db.exec('SET ROLE service_role');
  };
  const claimDying = async () => (await db.query(
    "SELECT * FROM claim_mobile_push_jobs(100) WHERE kind='tamagotchi_dying' ORDER BY token"
  )).rows;
  const eligible = async (job) => (await db.query('SELECT mobile_push_job_is_eligible($1) AS ok', [job.id])).rows[0].ok;
  const clearDying = () => db.query("DELETE FROM mobile_push_jobs WHERE kind='tamagotchi_dying'");

  await db.query("INSERT INTO mobile_push_devices(token,user_id,platform,needs) VALUES ('ExpoPushToken[tablet]',$1,'ios',true)", [player]);
  assert.deepEqual((await db.query('SELECT id, death_active_since FROM tavern_settings')).rows,
    [{ id: true, death_active_since: null }]);

  // Switched off: weeks of empty bars notify nobody.
  await setState(empty({ lastUpdatedAt: ago(500), dyingSince: ago(500) }));
  assert.equal((await claimDying()).length, 0);
  await setActive(new Date(Date.now() + HOUR).toISOString());
  assert.equal((await claimDying()).length, 0, 'switch-on date in the future');

  // Switched on: the 48 hours start at the switch-on date.
  const active = ago(1);
  await setActive(active);
  const jobs = await claimDying();
  assert.equal(jobs.length, 2, 'one job per device');
  for (const job of jobs) {
    assert.equal(job.character_id, character);
    assert.equal(job.campaign_id, campaign);
    assert.equal(job.stat, null);
    assert.equal(job.source_id, `${character}:dying:${Math.floor(Date.parse(active) / 1000)}`);
    assert.equal(await eligible(job), true);
  }
  assert.equal((await claimDying()).length, 0, 'no duplicate on the next scan');

  // A cure ends eligibility.
  await setState({ hunger: 50, energy: 50, happiness: 50, hygiene: 50, lastUpdatedAt: ago(0) });
  assert.equal(await eligible(jobs[0]), false);

  // Entering the dying state again is a new episode; death ends eligibility.
  await setActive(ago(100));
  await setState(empty({ lastUpdatedAt: ago(2) }));
  const again = await claimDying();
  assert.equal(again.length, 2);
  assert.equal(await eligible(again[0]), true);
  await setActive(ago(200));
  await setState(empty({ lastUpdatedAt: ago(2), dyingSince: ago(49) }));
  assert.equal(await eligible(again[0]), false);
  await clearDying();
  assert.equal((await claimDying()).length, 0, 'dead characters are not notified');

  // Recipient preferences and membership.
  await setState(empty({ lastUpdatedAt: ago(3) }));
  const [own] = await claimDying();
  await db.query('UPDATE mobile_push_devices SET needs=false WHERE token=$1', [own.token]);
  assert.equal(await eligible(own), false);
  await db.query('UPDATE mobile_push_devices SET needs=true WHERE token=$1', [own.token]);
  await db.query('UPDATE profiles SET notifications_disabled=true WHERE id=$1', [player]);
  assert.equal(await eligible(own), false);
  await db.query('UPDATE profiles SET notifications_disabled=false WHERE id=$1', [player]);
  await db.query('DELETE FROM campaign_members WHERE campaign_id=$1 AND player_id=$2', [campaign, player]);
  assert.equal(await eligible(own), false);
  await db.query('INSERT INTO campaign_members VALUES ($1,$2)', [campaign, player]);
  assert.equal(await eligible(own), true);

  // Same result as the TypeScript rules, including stored values they reject.
  const activeSince = ago(1000);
  await setActive(activeSince);
  const lastUpdatedAt = new Date(Math.floor(Date.now() / 1000) * 1000 - 45 * HOUR).toISOString();
  const states = [
    ...[1, 7, 13, 40, 65, 99, 100].flatMap((value) => ['hunger', 'happiness', 'energy', 'hygiene'].map((stat) =>
      empty({ [stat]: value, lastUpdatedAt }))),
    empty({ hunger: 0.4, energy: -5, lastUpdatedAt }),
    empty({ hygiene: 2.5, lastUpdatedAt }),
    { lastUpdatedAt },
    { hunger: '0', energy: null, happiness: {}, hygiene: true, lastUpdatedAt },
    empty({ hunger: 1000, lastUpdatedAt }),
    empty({ lastUpdatedAt: 'ieri', dyingSince: ago(3) }),
    empty({ lastUpdatedAt: ago(3), dyingSince: '2026-99-99T12:00:00Z' }),
    empty({ lastUpdatedAt: ago(3), dyingSince: 12 }),
    empty({ lastUpdatedAt: ago(90), dyingSince: ago(3) }),
    empty({ hunger: 100, lastUpdatedAt: ago(30), dyingSince: ago(3) }),
    empty({ lastUpdatedAt: '2026-99-99T12:00:00Z' }),
    empty({ lastUpdatedAt: 5 }),
    empty({}),
    empty({ hunger: 100, lastUpdatedAt: ago(1) }),
    empty({ lastUpdatedAt: ago(90), graceSince: ago(2) }),
    empty({ lastUpdatedAt: ago(90), graceSince: ago(60) }),
    empty({ lastUpdatedAt: ago(2), graceSince: ago(60) }),
    empty({ lastUpdatedAt: ago(3), dyingSince: ago(3), graceSince: ago(1) }),
    empty({ lastUpdatedAt: ago(3), graceSince: '2026-99-99T12:00:00Z' }),
    empty({ lastUpdatedAt: ago(3), graceSince: 12 }),
    [], 'rotto', 7,
  ];
  let dyingCases = 0;
  for (const raw of states) {
    await clearDying();
    await setState(raw);
    const now = new Date().toISOString();
    // Without a stored timestamp the app restarts the clock at every read: no alert.
    const stored = typeof raw?.lastUpdatedAt === 'string';
    const life = getTavernLife(normalizeTamagotchiState(raw, now), activeSince, now);
    const expected = stored && life.status === 'dying'
      ? [`${character}:dying:${Math.floor((Date.parse(life.diesAt) - 48 * HOUR) / 1000)}`]
      : [];
    const found = [...new Set((await claimDying()).map((job) => job.source_id))];
    assert.deepEqual(found, expected, `parity with TypeScript: ${JSON.stringify(raw)}`);
    dyingCases += expected.length;
  }
  assert.ok(dyingCases > 30);

  // Assigning the PG to a player restarts the countdown, also when a GM does it.
  const other = '10000000-0000-0000-0000-000000000003';
  const readState = async () => (await db.query(
    'SELECT tamagotchi_state AS state FROM campaign_characters WHERE id=$1', [character])).rows[0].state;
  const assign = async (to) => {
    await db.exec('RESET ROLE; SET ROLE authenticated');
    await db.query('UPDATE campaign_characters SET assigned_to=$2 WHERE id=$1', [character, to]);
    await db.exec('RESET ROLE; SET ROLE service_role');
  };
  const before = empty({ lastUpdatedAt: ago(500), stateVersion: 7 });
  await setState(before);
  await assign(null);
  assert.deepEqual(await readState(), before, 'removing the player leaves the state alone');
  const assignedAt = Date.now();
  await assign(other);
  const restarted = await readState();
  assert.match(restarted.graceSince, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.ok(Math.abs(Date.parse(restarted.graceSince) - assignedAt) < 60000);
  assert.equal(restarted.stateVersion, 8);
  assert.equal(getTavernLife(normalizeTamagotchiState(restarted), activeSince, new Date().toISOString()).status, 'dying');
  await assign(other);
  assert.deepEqual(await readState(), restarted, 'same player: nothing changes');
  await setState({ stateVersion: 'x' });
  await assign(player);
  assert.equal((await readState()).stateVersion, 1);
  for (const raw of [null, [], 7]) {
    await assign(null);
    await setState(raw);
    await assign(player);
    assert.deepEqual(await readState(), raw);
  }

  // The setting is a single server-only row.
  await assert.rejects(() => db.query('INSERT INTO tavern_settings(id) VALUES (false)'));
  await assert.rejects(() => db.query('UPDATE tavern_settings SET death_active_since=now()'));
  await db.exec('RESET ROLE');
  await assert.rejects(() => db.query('INSERT INTO tavern_settings(id) VALUES (false)'));
  await assert.rejects(() => db.query('INSERT INTO tavern_settings(id) VALUES (true)'));
  await assert.rejects(() => db.query('INSERT INTO tavern_settings DEFAULT VALUES'));
  for (const role of ['authenticated', 'anon']) {
    await db.exec(`SET ROLE ${role}`);
    await assert.rejects(() => db.query('SELECT * FROM tavern_settings'), /permission denied/);
    await assert.rejects(() => db.query('UPDATE tavern_settings SET death_active_since=now()'), /permission denied/);
    await assert.rejects(() => db.query('DELETE FROM tavern_settings'), /permission denied/);
    await db.exec('RESET ROLE');
  }
}

const veteran = { campaign: '20000000-0000-0000-0000-000000000009', character: '50000000-0000-0000-0000-000000000009' };

// A PG already past two milestones when the feature is released.
async function seedVeteran(db) {
  await db.query("INSERT INTO campaigns(id,name) VALUES ($1,'Veterani')", [veteran.campaign]);
  await db.exec('SET ROLE service_role');
  await db.query("INSERT INTO campaign_characters(id,campaign_id,name,tavern_score) VALUES ($1,$2,'Veterano',30000)",
    [veteran.character, veteran.campaign]);
  await db.exec('RESET ROLE');
}

async function verifyTavernMilestones(db, { player, gm }) {
  const [outsider, disabled, muted] = [1, 2, 3].map((n) => `40000000-0000-0000-0000-00000000000${n}`);
  await db.exec('RESET ROLE');
  for (const id of [outsider, disabled, muted]) {
    await db.query('INSERT INTO auth.users VALUES ($1)', [id]);
    await db.query('INSERT INTO profiles(id,notifications_disabled) VALUES ($1,$2)', [id, id === muted]);
  }
  await db.query(`INSERT INTO mobile_push_devices(token,user_id,platform,enabled,whispers,sessions,needs) VALUES
    ('ExpoPushToken[outsider]',$1,'ios',true,false,false,false),
    ('ExpoPushToken[disabled]',$2,'ios',false,true,true,true),
    ('ExpoPushToken[muted]',$3,'android',true,true,true,true)`, [outsider, disabled, muted]);
  await db.exec('SET ROLE service_role');

  const create = async (type, extra = {}) => {
    await db.exec('RESET ROLE');
    const campaign = (await db.query(
      "INSERT INTO campaigns(id,gm_id,type,name,concluded_at) VALUES (gen_random_uuid(),$1,$2,'Eldaria',$3) RETURNING id",
      [gm, type, extra.concludedAt ?? null])).rows[0].id;
    await db.exec('SET ROLE service_role');
    const character = (await db.query(
      "INSERT INTO campaign_characters(id,campaign_id,assigned_to,name) VALUES (gen_random_uuid(),$1,$2,'Brom') RETURNING id",
      [campaign, player])).rows[0].id;
    return { campaign, character };
  };
  const setScore = (character, score) =>
    db.query('UPDATE campaign_characters SET tavern_score=$2 WHERE id=$1', [character, score]);
  const jobs = async () => (await db.query(
    "SELECT * FROM mobile_push_jobs WHERE kind='tavern_milestone' ORDER BY id")).rows;
  const clear = () => db.query('DELETE FROM mobile_push_jobs');
  const eligible = async (job) => (await db.query('SELECT mobile_push_job_is_eligible($1) AS ok', [job.id])).rows[0].ok;

  const { campaign, character } = await create('long');
  const recipients = (await db.query(
    `SELECT d.token FROM mobile_push_devices d JOIN profiles p ON p.id=d.user_id
     WHERE d.enabled AND NOT coalesce(p.notifications_disabled,false) ORDER BY d.token`)).rows.map((r) => r.token);
  assert.ok(recipients.includes('ExpoPushToken[outsider]'));
  assert.ok(!recipients.includes('ExpoPushToken[disabled]'));
  assert.ok(!recipients.includes('ExpoPushToken[muted]'));

  await clear();
  await setScore(character, 9999);
  assert.equal((await jobs()).length, 0);
  await setScore(character, 10000);
  const first = await jobs();
  assert.deepEqual(first.map((job) => job.token).sort(), [...recipients].sort());
  for (const job of first) {
    assert.equal(job.source_id, `${character}:milestone:10000`);
    assert.equal(job.campaign_id, campaign);
    assert.equal(job.character_id, character);
    assert.deepEqual(job.details, { characterName: 'Brom', campaignName: 'Eldaria', milestone: 10000 });
  }

  await clear();
  await setScore(character, 24999);
  await setScore(character, 0);
  await setScore(character, 12000);
  assert.equal((await jobs()).length, 0, 'same milestone never alerts twice');
  await setScore(character, 25000);
  assert.equal((await jobs()).length, recipients.length);
  assert.ok((await jobs()).every((job) => job.details.milestone === 25000));

  // Jumping several milestones alerts only the highest one.
  await clear();
  await setScore(character, 170000);
  assert.equal((await jobs()).length, recipients.length);
  assert.ok((await jobs()).every((job) => job.details.milestone === 150000));

  // Everything else goes first in the queue.
  const outsiderJob = (await jobs()).find((job) => job.token === 'ExpoPushToken[outsider]');
  await db.query("INSERT INTO mobile_push_jobs(user_id,token,kind,source_id) VALUES ($1,'ExpoPushToken[test]','whisper',gen_random_uuid()::text)", [player]);
  const claimed = (await db.query('SELECT * FROM claim_mobile_push_jobs(1)')).rows;
  assert.deepEqual(claimed.map((job) => job.kind), ['whisper']);

  assert.equal(await eligible(outsiderJob), true);
  await db.query("UPDATE profiles SET notifications_disabled=true WHERE id=$1", [outsider]);
  assert.equal(await eligible(outsiderJob), false);
  await db.query("UPDATE profiles SET notifications_disabled=false WHERE id=$1", [outsider]);
  await db.query("UPDATE mobile_push_devices SET enabled=false WHERE token='ExpoPushToken[outsider]'");
  assert.equal(await eligible(outsiderJob), false);
  await db.query("UPDATE mobile_push_devices SET enabled=true WHERE token='ExpoPushToken[outsider]'");
  // The PG is no longer in the campaign of the alert.
  await db.query('UPDATE campaign_characters SET campaign_id=$2 WHERE id=$1', [character, veteran.campaign]);
  assert.equal(await eligible(outsiderJob), false);

  await clear();
  for (const target of [await create('long', { concludedAt: new Date().toISOString() }), await create('oneshot')]) {
    await setScore(target.character, 60000);
  }
  assert.equal((await jobs()).length, 0, 'only running Long campaigns');

  // The PG that was already past 25000 at release alerts from the next milestone.
  await db.query('UPDATE campaign_characters SET assigned_to=$2 WHERE id=$1', [veteran.character, player]);
  await setScore(veteran.character, 49999);
  assert.equal((await jobs()).length, 0);
  await setScore(veteran.character, 50000);
  assert.equal((await jobs()).length, recipients.length);

  await db.exec('RESET ROLE');
  for (const [score, expected] of [[9999, null], [10000, 10000], [49999, 25000], [99999, 50000], [100000, 100000], [149999, 100000], [200000, 200000]]) {
    const value = (await db.query('SELECT private.tavern_milestone($1) AS m', [score])).rows[0].m;
    assert.equal(value === null ? null : Number(value), expected);
  }
  for (const role of ['authenticated', 'anon']) {
    await db.exec(`SET ROLE ${role}`);
    await assert.rejects(() => db.query('SELECT * FROM private.tavern_milestone_state'), /permission denied/);
    await db.exec('RESET ROLE');
  }
}

(async()=>{
 const db=new PGlite();
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
 ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
 CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id),notifications_disabled boolean DEFAULT false);
 CREATE TABLE public.campaigns(id uuid PRIMARY KEY,gm_id uuid,type text NOT NULL DEFAULT 'long',name text,concluded_at timestamptz);
 CREATE TABLE public.campaign_members(campaign_id uuid, player_id uuid, PRIMARY KEY(campaign_id,player_id));
 CREATE TABLE public.campaign_characters(id uuid PRIMARY KEY,campaign_id uuid NOT NULL REFERENCES public.campaigns(id),assigned_to uuid REFERENCES public.profiles(id),name text NOT NULL);
 CREATE TABLE public.sessions(id uuid PRIMARY KEY,campaign_id uuid,scheduled_at timestamptz,status text,location text,title text);
 CREATE TABLE public.session_signups(id uuid PRIMARY KEY,session_id uuid,player_id uuid,status text);
 CREATE TABLE public.secret_whispers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),campaign_id uuid,sender_id uuid,receiver_id uuid,message text,image_url text,created_at timestamptz DEFAULT now());
 ALTER TABLE public.secret_whispers ENABLE ROW LEVEL SECURITY;
 CREATE POLICY secret_whispers_select ON public.secret_whispers FOR SELECT TO authenticated USING(auth.uid()=sender_id OR auth.uid()=receiver_id);
 GRANT SELECT,INSERT ON public.secret_whispers TO authenticated;
 GRANT SELECT ON public.campaigns,public.profiles TO authenticated;
 GRANT ALL ON public.profiles,public.campaigns,public.sessions,public.session_signups,public.secret_whispers,public.campaign_members,public.campaign_characters TO service_role;
 GRANT SELECT,INSERT,UPDATE ON public.campaign_characters TO authenticated;
 `);
 const migrationSuffixes = [
   '_mobile_push_notifications.sql',
   '_mobile_account_and_whisper_safety.sql',
   '_character_tamagotchi.sql',
   '_tavern_cumulative_score.sql',
   '_mobile_tamagotchi_need_pushes.sql',
   '_tavern_pg_death.sql',
   '_mobile_whisper_read_state.sql',
   '_tavern_milestone_pushes.sql',
 ];
 const migrations=fs.readdirSync(root+'/supabase/migrations').filter(n=>migrationSuffixes.some(suffix=>n.endsWith(suffix))).sort();
 assert.equal(migrations.length,migrationSuffixes.length);
 for(const file of migrations) {
   if (file.endsWith('_tavern_milestone_pushes.sql')) await seedVeteran(db);
   await db.exec(fs.readFileSync(root+'/supabase/migrations/'+file,'utf8'));
 }
 assert.equal((await db.query('SELECT * FROM mobile_push_jobs')).rows.length, 0, 'backfill queues nothing');
 assert.deepEqual((await db.query('SELECT character_id, highest::int FROM private.tavern_milestone_state')).rows,
   [{ character_id: veteran.character, highest: 25000 }]);
 const gm='10000000-0000-0000-0000-000000000001',player='10000000-0000-0000-0000-000000000002',foreign='10000000-0000-0000-0000-000000000003',campaign='20000000-0000-0000-0000-000000000001',session='30000000-0000-0000-0000-000000000001';
 await db.exec(`INSERT INTO auth.users VALUES ('${gm}'),('${player}'),('${foreign}'); INSERT INTO profiles(id) SELECT id FROM auth.users;
 INSERT INTO campaigns(id,gm_id) VALUES ('${campaign}','${gm}');
 INSERT INTO campaign_members VALUES ('${campaign}','${player}');
 INSERT INTO sessions VALUES ('${session}','${campaign}',now()+interval '45 minutes','scheduled','Tavolo','Sessione');
 INSERT INTO session_signups VALUES (gen_random_uuid(),'${session}','${player}','confirmed');
 INSERT INTO mobile_push_devices(token,user_id,platform) VALUES ('ExpoPushToken[test]','${player}','ios');
 INSERT INTO secret_whispers(campaign_id,sender_id,receiver_id,message) VALUES ('${campaign}','${gm}','${player}','SECRET');`);
 let result=await db.query('SELECT * FROM mobile_push_jobs'); assert.equal(result.rows.length,1); assert.equal(result.rows[0].kind,'whisper');
 await db.exec('SET ROLE service_role');
 result=await db.query('SELECT * FROM claim_mobile_push_jobs(50)'); assert.equal(result.rows.length,2); assert.ok(result.rows.every(j=>j.attempts===1));
 for(const job of result.rows) assert.equal((await db.query('SELECT mobile_push_job_is_eligible($1) AS ok',[job.id])).rows[0].ok,true);
 assert.equal((await db.query('SELECT * FROM claim_mobile_push_jobs(50)')).rows.length,0);
 await db.exec('RESET ROLE');
 await db.exec(`SELECT set_config('request.jwt.claim.sub','${player}',false); SET ROLE authenticated;`);
 await assert.rejects(()=>db.query('SELECT * FROM mobile_push_devices'));
 await assert.rejects(()=>db.query('SELECT * FROM claim_mobile_push_jobs(50)'));
 await assert.rejects(()=>db.query(`INSERT INTO whisper_user_blocks(blocker_id,blocked_id) VALUES ('${gm}','${player}')`));
 await db.query(`INSERT INTO whisper_user_blocks(blocker_id,blocked_id) VALUES ('${player}','${gm}')`);
 assert.equal((await db.query('SELECT whisper_unread_count() AS n')).rows[0].n,0);
 await assert.rejects(()=>db.query(`INSERT INTO secret_whispers(campaign_id,sender_id,receiver_id,message) VALUES ('${campaign}','${player}','${gm}','blocked')`));
 await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub','${gm}',false); SET ROLE authenticated;`);
 await assert.rejects(()=>db.query(`INSERT INTO secret_whispers(campaign_id,sender_id,receiver_id,message) VALUES ('${campaign}','${gm}','${player}','reverse blocked')`));
 assert.equal((await db.query('SELECT * FROM whisper_user_blocks')).rows.length,0);
 await db.exec('RESET ROLE; SET ROLE service_role');
 result=await db.query("SELECT id FROM mobile_push_jobs WHERE kind='whisper'");
 assert.equal((await db.query('SELECT mobile_push_job_is_eligible($1) AS ok',[result.rows[0].id])).rows[0].ok,false);
 await db.exec("UPDATE sessions SET status='cancelled'");
 result=await db.query("SELECT id FROM mobile_push_jobs WHERE kind='session_reminder'");
 assert.equal((await db.query('SELECT mobile_push_job_is_eligible($1) AS ok',[result.rows[0].id])).rows[0].ok,false);
 await db.exec('RESET ROLE');
 result=await db.query("SELECT count(*)::integer n FROM mobile_push_jobs WHERE kind='session_changed'"); assert.equal(result.rows[0].n,1);
 await db.exec(`SELECT set_config('request.jwt.claim.sub','${player}',false); SET ROLE authenticated;`);
 result=await db.query('SELECT id FROM secret_whispers LIMIT 1'); const whisper=result.rows[0].id;
 await db.query(`INSERT INTO whisper_reports(reporter_id,reported_user_id,whisper_id,campaign_id,reason) VALUES ('${player}','${gm}','${whisper}','${campaign}','Abuso')`);
 await assert.rejects(()=>db.query(`INSERT INTO whisper_reports(reporter_id,reported_user_id,whisper_id,campaign_id,reason) VALUES ('${foreign}','${gm}','${whisper}','${campaign}','Abuso')`));
 await assert.rejects(()=>db.query('SELECT * FROM account_deletion_requests'));
 await db.exec('RESET ROLE; SET ROLE service_role');
 await db.query(`INSERT INTO account_deletion_requests(user_id) VALUES ('${player}')`);
 await assert.rejects(()=>db.query(`INSERT INTO account_deletion_requests(user_id) VALUES ('${player}')`));
 await verifyTavern(db, { player, foreign, campaign });
 await db.query('DELETE FROM whisper_user_blocks WHERE blocker_id=$1', [player]);
 await db.query('DELETE FROM secret_whispers WHERE receiver_id=$1', [player]);
 await verifyWhisperReadState(db, { player, gm, foreign, campaign });
 await verifyWhisperAssignments(db, { player, gm, foreign });
 await verifyTavernMilestones(db, { player, gm });
 await verifyCharacterDeletion(db, { player, gm });
 console.log('PASS: mobile migrations, session and whisper delivery, account safety, atomic Tavern scoring and four independent need alerts, the dying alert, the Tavern milestones and character deletion');
 await db.close();
})().catch(e=>{ console.error(e);process.exit(1); });
