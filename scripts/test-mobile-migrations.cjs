const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'); const assert=require('node:assert/strict');
const root=process.cwd();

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
}

(async()=>{
 const db=new PGlite();
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
 CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id),notifications_disabled boolean DEFAULT false);
 CREATE TABLE public.campaigns(id uuid PRIMARY KEY,gm_id uuid,type text NOT NULL DEFAULT 'long');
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
 ];
 const migrations=fs.readdirSync(root+'/supabase/migrations').filter(n=>migrationSuffixes.some(suffix=>n.endsWith(suffix))).sort();
 assert.equal(migrations.length,migrationSuffixes.length);
 for(const file of migrations) await db.exec(fs.readFileSync(root+'/supabase/migrations/'+file,'utf8'));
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
 console.log('PASS: mobile migrations, session and whisper delivery, account safety, atomic Tavern scoring and four independent need alerts');
 await db.close();
})().catch(e=>{ console.error(e);process.exit(1); });
