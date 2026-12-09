import {randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import type {PoolClient} from 'pg';
const derive=promisify(scrypt);
export type Role='owner'|'editor'|'viewer';
export function mayWrite(role: Role){return role==='owner'||role==='editor';}
export function mayBill(role: Role){return role==='owner';}
export const tokenHash=(token:string)=>createHash('sha256').update(token).digest('hex');
export function newToken(){return randomBytes(32).toString('base64url');}
export async function hashPassword(password:string,salt=randomBytes(16).toString('hex')){
 const digest=await derive(password,salt,64) as Buffer;return `${salt}:${digest.toString('hex')}`;
}
export async function checkPassword(password:string,stored:string){
 if(!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(stored)||password.length>256)return false;
 const [salt]=stored.split(':');return timingSafeEqual(Buffer.from(stored),Buffer.from(await hashPassword(password,salt)));
}
const fakeHash='0'.repeat(32)+':'+ '0'.repeat(128);
export async function issueSession(db:PoolClient,email:string,password:string){
 const {rows}=await db.query('SELECT id,password_hash FROM account WHERE email=$1',[email.toLowerCase().trim()]);
 const user=rows[0];if(!await checkPassword(password,user?.password_hash??fakeHash)||!user)return null;
 const token=newToken();await db.query("INSERT INTO session(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '8 hours')",[tokenHash(token),user.id]);return token;
}
export async function tenantContext(db:PoolClient,token:string|undefined,slug:string){
 if(!token || !/^[\w-]{43}$/.test(token) || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug))return null;
 const {rows}=await db.query(`SELECT t.id,t.slug,t.stripe_customer_id,t.subscription_status,m.role
 FROM session s JOIN member m ON m.account_id=s.account_id JOIN tenant t ON t.id=m.tenant_id
 WHERE s.token_hash=$1 AND s.expires_at>now() AND t.slug=$2`,[tokenHash(token),slug]);
 const tenant=rows[0] as {id:string;slug:string;stripe_customer_id:string|null;subscription_status:string;role:Role}|undefined;
 if(tenant)await db.query("SELECT set_config('app.tenant_id',$1,true)",[tenant.id]);
 return tenant??null;
}
export function sameOrigin(origin:string|null,base:string|undefined){if(!origin||!base)return false;try{return new URL(base).origin===origin;}catch{return false;}}
