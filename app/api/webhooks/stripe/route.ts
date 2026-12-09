import { transaction } from '../../../../lib/db.ts';
import {readText,reply} from '../../../../lib/http.ts';
import {stripeSignatureValid,billingEvent} from '../../../../lib/stripe.ts';
import {enqueue} from '../../../../lib/jobs.ts';
export const runtime='nodejs';
export async function POST(req:Request){
 if(!process.env.STRIPE_WEBHOOK_SECRET)return reply({error:'webhook_not_configured'},503);
 let body;try{body=await readText(req,262144);}catch{return reply({error:'invalid_body'},400);}
 if(!stripeSignatureValid(body,req.headers.get('stripe-signature'),process.env.STRIPE_WEBHOOK_SECRET))return reply({error:'invalid_signature'},400);
 let decoded;try{decoded=JSON.parse(body);}catch{return reply({error:'invalid_json'},400);}
 const event=billingEvent(decoded);if(!event)return reply({result:'ignored'});
 try{
  const outcome=await transaction(db=>enqueue(db,event));
  console.log(JSON.stringify({component:'stripe-webhook',result:outcome,at:new Date().toISOString()}));
  return reply({result:outcome});
 }catch{
  console.error(JSON.stringify({component:'stripe-webhook',result:'database_error',at:new Date().toISOString()}));
  return reply({error:'temporary_failure'},503);
 }
}
