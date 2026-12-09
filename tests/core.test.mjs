import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {hashPassword,checkPassword,newToken,mayWrite,mayBill,sameOrigin} from '../lib/auth.ts';
import {stripeSignatureValid,billingEvent,customerStatus,stripeTestKey} from '../lib/stripe.ts';
import {delay} from '../lib/jobs.ts';
const ts=1800000000,key='whsec_fixture',body='{"sample":"event"}';
const sig=createHmac('sha256',key).update(`${ts}.${body}`).digest('hex');
test('Stripe signatures verify only exact raw body within both clock bounds',()=>{
 assert.equal(stripeSignatureValid(body,`t=${ts},v1=${sig}`,key,ts),true);
 assert.equal(stripeSignatureValid(body+' ',`t=${ts},v1=${sig}`,key,ts),false);
 for(const delta of [301,-301])assert.equal(stripeSignatureValid(body,`t=${ts},v1=${sig}`,key,ts+delta),false);
 assert.equal(stripeSignatureValid(body,`t=${ts},t=${ts},v1=${sig}`,key,ts),false);
 assert.equal(stripeSignatureValid(body,`t=${ts},v1=abcd,v1=${sig}`,key,ts),true);
});
test('only supported signed-test payload shape becomes billing work',()=>{
 const e={id:'evt_sample',livemode:false,type:'customer.subscription.updated',data:{object:{customer:'cus_sample'}}};
 assert.deepEqual(billingEvent(e),{id:'evt_sample',customer:'cus_sample'});
 for(const bad of [{...e,livemode:true},{...e,data:{object:{customer:'someone-else'}}},{...e,type:'charge.succeeded'}])assert.equal(billingEvent(bad),null);
 assert.throws(()=>stripeTestKey('sk_live_no'),/stripe_test_key_required/);
});
test('snapshot entitlement is based on current statuses, not webhook arrival order',()=>{
 assert.equal(customerStatus(['canceled','active']),'active');
 assert.equal(customerStatus(['active','canceled']),'active');
 assert.equal(customerStatus(['unknown']),'none');
});
test('roles independently restrict writes and billing',()=>{
 assert.equal(mayWrite('viewer'),false);assert.equal(mayWrite('editor'),true);assert.equal(mayWrite('owner'),true);
 assert.equal(mayBill('owner'),true);assert.equal(mayBill('editor'),false);assert.equal(mayBill('viewer'),false);
});
test('session secrets are randomized and passwords are salted',async()=>{
 const a=await hashPassword('demo correct horse'),b=await hashPassword('demo correct horse');assert.notEqual(a,b);
 assert.equal(await checkPassword('demo correct horse',a),true);assert.equal(await checkPassword('wrong',a),false);
 assert.equal(await checkPassword('demo correct horse','broken'),false);
 assert.notEqual(newToken(),newToken());assert.equal(newToken().length,43);
});
test('strict origins and bounded retry delay',()=>{
 assert.equal(sameOrigin('http://localhost:3000','http://localhost:3000/'),true);
 assert.equal(sameOrigin('https://example.test','http://localhost:3000'),false);
 assert.equal(sameOrigin(null,'http://localhost:3000'),false);
 assert.equal(delay(1),10);assert.equal(delay(6),320);assert.equal(delay(999),600);
});
