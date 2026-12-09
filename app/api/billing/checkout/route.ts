import type { NextRequest } from 'next/server';
import {mayBill,tenantContext} from '../../../../lib/auth.ts';
import {transaction} from '../../../../lib/db.ts';
import {COOKIE,readObject,reply,writeAllowed} from '../../../../lib/http.ts';
import {checkout} from '../../../../lib/stripe.ts';
export const runtime='nodejs';
export async function POST(req:NextRequest){
 if(!writeAllowed(req))return reply({error:'origin'},403);
 let input;try{input=await readObject(req,4096);}catch{return reply({error:'invalid_request'},400);}
 if(typeof input.tenant!=='string')return reply({error:'invalid_request'},400);
 const slug=input.tenant;
 const t=await transaction(db=>tenantContext(db,req.cookies.get(COOKIE)?.value,slug));
 if(!t)return reply({error:'tenant_not_found'},404);
 if(!mayBill(t.role))return reply({error:'forbidden'},403);
 if(!t.stripe_customer_id||!process.env.STRIPE_SECRET_KEY||!process.env.STRIPE_PRICE_ID)return reply({error:'billing_not_configured'},503);
 if(['active','trialing','past_due','unpaid','paused','incomplete'].includes(t.subscription_status))return reply({error:'subscription_already_exists'},409);
 try{return reply({url:await checkout(t.stripe_customer_id)});}catch{return reply({error:'checkout_unavailable'},502);}
}
