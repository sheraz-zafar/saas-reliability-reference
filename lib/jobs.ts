import type {PoolClient} from 'pg';
import {transaction} from './db.ts';
import {subscriptionSnapshot} from './stripe.ts';
export async function enqueue(db:PoolClient,event:{id:string;customer:string}){
 const tenant=await db.query('SELECT id FROM tenant WHERE stripe_customer_id=$1',[event.customer]);
 if(!tenant.rowCount)return 'unknown_customer';
 const seen=await db.query('INSERT INTO webhook_event(id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id',[event.id]);
 if(!seen.rowCount)return 'duplicate';
 await db.query('INSERT INTO billing_job(stripe_event,tenant_id) VALUES($1,$2)',[event.id,tenant.rows[0].id]);
 return 'queued';
}
export function delay(attempts:number){return Math.min(600,5*2**Math.min(attempts,7));}
export async function runOne(snapshot=subscriptionSnapshot){
 return transaction(async db=>{
  const {rows}=await db.query(`SELECT j.id,j.attempts,t.id AS tenant,t.stripe_customer_id AS customer
    FROM billing_job j JOIN tenant t ON t.id=j.tenant_id
    WHERE j.state='ready' AND j.available_at<=now()
    ORDER BY j.available_at,j.id LIMIT 1 FOR UPDATE OF j,t SKIP LOCKED`);
  const job=rows[0];if(!job)return {result:'idle'};
  let status:string;
  try {status=await snapshot(job.customer);}
  catch {
    const attempts=job.attempts+1;
    await db.query(`UPDATE billing_job SET attempts=$2,
       state=CASE WHEN $2>=6 THEN 'dead' ELSE 'ready' END,
       available_at=now()+($3::int * interval '1 second'),
       error_class='snapshot_failed' WHERE id=$1`,[job.id,attempts,delay(attempts)]);
    return {result:attempts>=6?'dead':'retry',job:job.id,attempts};
  }
  await db.query('UPDATE tenant SET subscription_status=$2,updated_at=now() WHERE id=$1',[job.tenant,status]);
  await db.query("UPDATE billing_job SET state='done',attempts=attempts+1,finished_at=now(),error_class=NULL WHERE id=$1",[job.id]);
  return {result:'done',job:job.id};
 });
}
