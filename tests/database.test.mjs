import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {getPool,transaction} from '../lib/db.ts';
import {hashPassword,issueSession,tenantContext} from '../lib/auth.ts';
import {enqueue,runOne} from '../lib/jobs.ts';

test('real PostgreSQL: role isolation, atomic webhook dedup, retry and crash recovery',{skip:!process.env.TEST_ADMIN_DATABASE_URL},async t=>{
 const admin=new pg.Client({connectionString:process.env.TEST_ADMIN_DATABASE_URL});
 await admin.connect();
 const d=new URL(process.env.TEST_ADMIN_DATABASE_URL);d.username='saas_app';d.password='local-app-only';process.env.DATABASE_URL=d.href;
 try{
  await admin.query(await readFile(new URL('../db/001-init.sql',import.meta.url),'utf8'));
  const {rows:tenants}=await admin.query("INSERT INTO tenant(slug,stripe_customer_id) VALUES('alpha','cus_alpha'),('beta','cus_beta') RETURNING id,slug");
  const alpha=tenants.find(r=>r.slug==='alpha').id,beta=tenants.find(r=>r.slug==='beta').id;
  const account=(await admin.query('INSERT INTO account(email,password_hash) VALUES($1,$2) RETURNING id',['owner@alpha.example',await hashPassword('correct horse local')])).rows[0].id;
  await admin.query("INSERT INTO member(account_id,tenant_id,role) VALUES($1,$2,'owner')",[account,alpha]);
  let token;
  await t.test('hashed expiring session scopes tenant context; SQL RLS rejects tenant spoofing',async()=>{
   assert.equal(await transaction(db=>issueSession(db,'owner@alpha.example','wrong')),null);
   token=await transaction(db=>issueSession(db,'owner@alpha.example','correct horse local'));assert.ok(token);
   assert.equal(await transaction(db=>tenantContext(db,token,'beta')),null);
   assert.equal((await transaction(db=>tenantContext(db,token,'alpha'))).role,'owner');
   await transaction(async db=>{await tenantContext(db,token,'alpha');await db.query("INSERT INTO project(tenant_id,name) VALUES($1,'Alpha project')",[alpha]);});
   await transaction(async db=>{await db.query("SELECT set_config('app.tenant_id',$1,true)",[beta]);assert.equal((await db.query('SELECT id FROM project')).rowCount,0);});
   assert.equal((await transaction(db=>db.query('SELECT id FROM project'))).rowCount,0);
   await assert.rejects(transaction(async db=>{await tenantContext(db,token,'alpha');await db.query("INSERT INTO project(tenant_id,name) VALUES($1,'Spoof')",[beta]);}),{code:'42501'});
   assert.equal((await admin.query('SELECT token_hash FROM session')).rows[0].token_hash.includes(token),false);
   await admin.query("UPDATE session SET expires_at=now()-interval '1 minute'");
   assert.equal(await transaction(db=>tenantContext(db,token,'alpha')),null);
  });
  await t.test('simultaneous duplicate webhooks enqueue exactly once; unknown customer is ignored',async()=>{
   const event={id:'evt_dupe',customer:'cus_alpha'};
   const result=await Promise.all([transaction(db=>enqueue(db,event)),transaction(db=>enqueue(db,event))]);
   assert.deepEqual(result.sort(),['duplicate','queued']);
   assert.equal(await transaction(db=>enqueue(db,{id:'evt_unknown',customer:'cus_unknown'})),'unknown_customer');
   assert.equal((await admin.query('SELECT count(*)::int AS n FROM billing_job')).rows[0].n,1);
  });
  await t.test('connection loss releases a claim; retry then completes once',async()=>{
   const crashed=new pg.Client({connectionString:d.href});await crashed.connect();
   await crashed.query('BEGIN');
   await crashed.query("SELECT id FROM billing_job WHERE stripe_event='evt_dupe' FOR UPDATE");
   assert.equal((await runOne(async()=> 'active')).result,'idle');
   await crashed.end();
   let r=await runOne(async()=>{throw Error('test failure')});
   assert.equal(r.result,'retry');assert.equal(r.attempts,1);
   assert.equal((await runOne(async()=> 'active')).result,'idle');
   await admin.query("UPDATE billing_job SET available_at=now()-interval '1 second'");
   r=await runOne(async c=>{assert.equal(c,'cus_alpha');return 'active';});
   assert.equal(r.result,'done');assert.equal((await runOne(async()=> 'canceled')).result,'idle');
   assert.equal((await admin.query("SELECT subscription_status FROM tenant WHERE slug='alpha'")).rows[0].subscription_status,'active');
   assert.equal((await admin.query("SELECT subscription_status FROM tenant WHERE slug='beta'")).rows[0].subscription_status,'none');
  });
  await t.test('job failures reach dead-letter state instead of retrying forever',async()=>{
   await transaction(db=>enqueue(db,{id:'evt_dead',customer:'cus_alpha'}));
   await admin.query("UPDATE billing_job SET attempts=5 WHERE stripe_event='evt_dead'");
   const r=await runOne(async()=>{throw Error('test failure')});
   assert.equal(r.result,'dead');assert.equal(r.attempts,6);
   assert.equal((await runOne(async()=> 'active')).result,'idle');
  });
 }finally{await getPool().end();await admin.end();}
});
