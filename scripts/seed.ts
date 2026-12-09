import pg from 'pg';
import {hashPassword} from '../lib/auth.ts';
const password=process.env.DEMO_PASSWORD;
if(!password || password.length<12)throw new Error('Set DEMO_PASSWORD (at least 12 characters); never publish it.');
const customer=process.env.STRIPE_ALPHA_CUSTOMER_ID??null;
if(customer&&!/^cus_[a-zA-Z0-9]+$/.test(customer))throw new Error('Invalid test customer ID.');
const pool=new pg.Pool({connectionString:process.env.ADMIN_DATABASE_URL});
const db=await pool.connect();
try{
 await db.query('BEGIN');
 for(const [slug,email,role,stripe] of [
  ['alpha','owner@alpha.example','owner',customer],
  ['alpha','viewer@alpha.example','viewer',customer],
  ['beta','owner@beta.example','owner',null],
 ]){
  const t=await db.query(`INSERT INTO tenant(slug,stripe_customer_id) VALUES($1,$2)
   ON CONFLICT(slug) DO UPDATE SET stripe_customer_id=coalesce(EXCLUDED.stripe_customer_id,tenant.stripe_customer_id) RETURNING id`,[slug,stripe]);
  const u=await db.query('INSERT INTO account(email,password_hash) VALUES($1,$2) ON CONFLICT(email) DO UPDATE SET password_hash=EXCLUDED.password_hash RETURNING id',[email,await hashPassword(password)]);
  await db.query('INSERT INTO member(tenant_id,account_id,role) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[t.rows[0].id,u.rows[0].id,role]);
 }
 await db.query('COMMIT');console.log('Seeded two fictional workspaces and three demo accounts.');
}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();await pool.end();}
