import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { enrichPlayerSession, resolveSignupTargetStatus } from "../../mobile/src/lib/session-booking";

test("signup policies keep the booking counts for eligible players and hide private rosters", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated;
      CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql STABLE
        AS $$ SELECT nullif(current_setting('test.uid', true), '') $$;
      CREATE TABLE campaigns (id text PRIMARY KEY, gm_id text, is_public bool, type text);
      CREATE TABLE campaign_members (campaign_id text, player_id text);
      CREATE TABLE sessions (id text PRIMARY KEY, campaign_id text, status text, max_players int DEFAULT 1);
      CREATE TABLE session_signups (id int GENERATED ALWAYS AS IDENTITY, session_id text, player_id text, status text);
      GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
      GRANT INSERT, UPDATE, DELETE ON session_signups TO authenticated;

      INSERT INTO campaigns VALUES ('long', 'gm', true, 'long'), ('demo', 'review', false, 'long'), ('short', 'gm', true, 'oneshot');
      INSERT INTO campaign_members VALUES ('long', 'member'), ('demo', 'booked');
      INSERT INTO sessions (id, campaign_id, status) VALUES
        ('guild', NULL, 'scheduled'), ('long', 'long', 'scheduled'), ('demo', 'demo', 'scheduled'),
        ('short', 'short', 'scheduled'), ('finished', 'short', 'completed');
      INSERT INTO session_signups (session_id, player_id, status)
        SELECT id, 'booked', 'confirmed' FROM sessions;

      ALTER TABLE campaign_members ENABLE ROW LEVEL SECURITY;
      CREATE POLICY read_own_membership ON campaign_members FOR SELECT USING (player_id = auth.uid());
      ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
      CREATE POLICY read_campaign ON campaigns FOR SELECT USING (
        is_public OR gm_id = auth.uid() OR EXISTS (SELECT 1 FROM campaign_members WHERE campaign_id = campaigns.id)
      );
      ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
      CREATE POLICY read_session ON sessions FOR SELECT USING (
        campaign_id IN (SELECT id FROM campaigns) OR (campaign_id IS NULL AND status = 'scheduled' AND auth.uid() IS NOT NULL)
      );
      ALTER TABLE session_signups ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "Everyone can view signups" ON session_signups FOR SELECT USING (true);
      CREATE POLICY own_signup ON session_signups FOR ALL USING (player_id = auth.uid());
      CREATE POLICY open_signup ON session_signups FOR SELECT TO authenticated USING (
        session_id IN (SELECT id FROM sessions WHERE campaign_id IS NULL AND status = 'scheduled')
      );
      CREATE POLICY gm_signup ON session_signups FOR SELECT USING (
        session_id IN (SELECT s.id FROM sessions s JOIN campaigns c ON c.id = s.campaign_id WHERE gm_id = auth.uid())
      );
      CREATE POLICY demo_scope ON session_signups AS RESTRICTIVE FOR ALL TO authenticated
        USING (auth.uid() <> 'review' OR session_id = 'demo');
    `);
    await db.exec(await readFile(
      new URL("../migrations/20261130101529_restrict_session_signup_reads.sql", import.meta.url), "utf8",
    ));

    const visibleSessions = async () => (await db.query<{ session_id: string }>(
      "SELECT session_id FROM session_signups ORDER BY session_id",
    )).rows.map(({ session_id }) => session_id);
    const signIn = (user: string) => db.query("SELECT set_config('test.uid', $1, false)", [user]);

    await db.exec("SET ROLE anon");
    assert.deepEqual(await visibleSessions(), []);
    await db.exec("SET ROLE authenticated");
    await signIn("other");
    assert.deepEqual(await visibleSessions(), ["guild", "short"]);
    await signIn("gm");
    assert.deepEqual(await visibleSessions(), ["finished", "guild", "long", "short"]);
    await signIn("review");
    assert.deepEqual(await visibleSessions(), ["demo"]);
    await signIn("booked");
    assert.deepEqual(await visibleSessions(), ["demo", "finished", "guild", "long", "short"]);
    await signIn("member");
    assert.deepEqual(await visibleSessions(), ["guild", "long", "short"]);

    const longSession = async () => (await db.query(`
      SELECT s.max_players, (SELECT jsonb_agg(signup) FROM session_signups signup WHERE signup.session_id = s.id)
        AS session_signups FROM sessions s WHERE s.id = 'long'
    `)).rows[0];
    let session = enrichPlayerSession(await longSession(), "member");
    assert.equal(session.confirmedCount, 1);
    assert.equal(resolveSignupTargetStatus(session.session_signups ?? [], session.max_players), "waitlist");
    await db.exec("INSERT INTO session_signups (session_id, player_id, status) VALUES ('long', 'member', 'waitlist')");
    session = enrichPlayerSession(await longSession(), "member");
    assert.equal(session.isWaitlist, true);
    await db.exec("UPDATE session_signups SET status = 'cancelled' WHERE session_id = 'long' AND player_id = 'member'");
    session = enrichPlayerSession(await longSession(), "member");
    assert.equal(session.mySignup, null);
    assert.equal(session.confirmedCount, 1);
  } finally {
    await db.close();
  }
});
