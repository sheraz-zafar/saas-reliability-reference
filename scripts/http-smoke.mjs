// Exercise built Next.js against the freshly seeded disposable demo DB only.
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
const origin=process.env.APP_ORIGIN??'http://localhost:3000';
assert.ok(['localhost','127.0.0.1'].includes(new URL(origin).hostname),'Smoke fixture targets loopback only.');
const password=process.env.DEMO_PASSWORD,secret=process.env.STRIPE_WEBHOOK_SECRET;
assert.ok(password&&secret);
async function req(path,{method='GET',body,headers={},expected=200}={}){
 const r=await fetch(origin+path,{method,headers:{...headers,...(body===undefined?{}:{'content-type':'application/json'})},body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)});
 const payload=await r.text();assert.equal(r.status,expected,`${method} ${path}: ${payload}`);
 return {headers:r.headers,body:r.headers.get('content-type')?.includes('application/json')?JSON.parse(payload):payload};
}
async function login(email){
 const result=await req('/api/login',{method:'POST',headers:{origin},body:{email,password}});
 const raw=result.headers.get('set-cookie');
 assert.match(raw,/HttpOnly/i);assert.match(raw,/SameSite=lax/i);return raw.split(';')[0];
}
assert.match((await req('/')).body,/SaaS reliability, by construction/);
assert.deepEqual((await req('/api/health')).body,{status:'ready'});
const owner=await login('owner@alpha.example');
const name='Integration smoke '+randomUUID();
await req('/api/projects',{method:'POST',headers:{origin,cookie:owner},body:{tenant:'alpha',name},expected:201});
assert.ok((await req('/api/projects?tenant=alpha',{headers:{cookie:owner}})).body.projects.some(p=>p.name===name));
await req('/api/projects?tenant=beta',{headers:{cookie:owner},expected:404});
await req('/api/projects',{method:'POST',headers:{origin:'https://foreign.example',cookie:owner},body:{tenant:'alpha',name},expected:403});
const viewer=await login('viewer@alpha.example');
await req('/api/projects',{method:'POST',headers:{origin,cookie:viewer},body:{tenant:'alpha',name},expected:403});
await req('/api/billing/checkout',{method:'POST',headers:{origin,cookie:viewer},body:{tenant:'alpha'},expected:403});
const beta=await login('owner@beta.example');
assert.ok(!(await req('/api/projects?tenant=beta',{headers:{cookie:beta}})).body.projects.some(p=>p.name===name));
await req('/api/login',{method:'DELETE',headers:{origin,cookie:owner}});
await req('/api/projects?tenant=alpha',{headers:{cookie:owner},expected:404});
const payload=JSON.stringify({id:'evt_'+randomUUID().replaceAll('-',''),livemode:false,type:'customer.subscription.updated',data:{object:{customer:process.env.STRIPE_ALPHA_CUSTOMER_ID}}});
const time=Math.floor(Date.now()/1000),signature=createHmac('sha256',secret).update(`${time}.${payload}`).digest('hex');
const path='/api/webhooks/stripe';
await req(path,{method:'POST',body:payload,headers:{'stripe-signature':'invalid'},expected:400});
const opts={method:'POST',body:payload,headers:{'stripe-signature':`t=${time},v1=${signature}`}};
assert.deepEqual((await req(path,opts)).body,{result:'queued'});
assert.deepEqual((await req(path,opts)).body,{result:'duplicate'});
console.log('HTTP smoke passed: page, readiness, session issue/revoke, tenant and role boundaries, same-origin writes, signed webhook replay.');
