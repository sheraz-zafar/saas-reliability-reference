import {createHmac,timingSafeEqual} from 'node:crypto';
export function stripeSignatureValid(body:string,header:string|null,secret:string|undefined,now=Math.floor(Date.now()/1000)){
 if(!header||!secret)return false;
 const parts=header.split(',').map(i=>i.trim().split('='));
 const times=parts.filter(([k])=>k==='t');
 if(times.length!==1||!/^\d{1,12}$/.test(times[0][1]??''))return false;
 const timestamp=Number(times[0][1]);
 if(Math.abs(now-timestamp)>300)return false;
 const expected=createHmac('sha256',secret).update(`${timestamp}.${body}`,'utf8').digest();
 return parts.some(([k,value])=>k==='v1'&&/^[a-f\d]{64}$/i.test(value??'')&&timingSafeEqual(expected,Buffer.from(value,'hex')));
}
export function billingEvent(v:unknown):{id:string;customer:string}|null{
 if(typeof v!=='object'||!v)return null;
 const e=v as {id?:string;type?:string;livemode?:boolean;data?:{object?:{customer?:string}}};
 const customer=e.data?.object?.customer;
 if(e.livemode!==false||typeof e.id!=='string'||!/^evt_[\w]{1,200}$/.test(e.id) || typeof customer!=='string'||!/^cus_[\w]{1,200}$/.test(customer))return null;
 if(!new Set(['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed']).has(e.type??''))return null;
 return {id:e.id,customer};
}
export function customerStatus(states:string[]){
 return ['active','trialing','past_due','unpaid','incomplete','paused','incomplete_expired','canceled'].find(x=>states.includes(x))??'none';
}
export function stripeTestKey(key:string|undefined){if(!key?.startsWith('sk_test_'))throw new Error('stripe_test_key_required');return key;}
async function stripe(path:string,data?:URLSearchParams){
 const key=stripeTestKey(process.env.STRIPE_SECRET_KEY);
 const response=await fetch('https://api.stripe.com/v1/'+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+key,...(data?{'Content-Type':'application/x-www-form-urlencoded'}:{})},body:data,signal:AbortSignal.timeout(5000),cache:'no-store'});
 if(!response.ok)throw new Error('stripe_read_or_write_failed');
 return response.json();
}
export async function subscriptionSnapshot(customer:string){
 const query=new URLSearchParams({customer,status:'all',limit:'100'});
 const response=await stripe('subscriptions?'+query);
 if(!Array.isArray(response.data)||response.has_more)throw new Error('stripe_snapshot_incomplete');
 const price=process.env.STRIPE_PRICE_ID;if(!price)throw new Error('stripe_price_required');
 return customerStatus(response.data.filter((s:{items?:{data?:{price?:{id?:string}}[]}})=>s.items?.data?.some(i=>i.price?.id===price)).map((s:{status:string})=>s.status));
}
export async function checkout(customer:string){
 const base=new URL(process.env.APP_ORIGIN??'').origin;
 const price=process.env.STRIPE_PRICE_ID;if(!/^price_[a-zA-Z0-9]+$/.test(price??''))throw new Error('stripe_price_required');
 const response=await stripe('checkout/sessions',new URLSearchParams({customer,mode:'subscription','line_items[0][price]':price!,'line_items[0][quantity]':'1',success_url:base+'/?checkout=return',cancel_url:base+'/?checkout=cancel'}));
 if(typeof response.url!=='string'||new URL(response.url).origin!=='https://checkout.stripe.com')throw new Error('stripe_bad_redirect');
 return response.url as string;
}
