import type { NextRequest } from 'next/server';
import {mayWrite,tenantContext} from '../../../lib/auth.ts';
import {transaction} from '../../../lib/db.ts';
import {COOKIE,readObject,reply,writeAllowed} from '../../../lib/http.ts';
export const runtime='nodejs';
export async function GET(req:NextRequest){
 const slug=req.nextUrl.searchParams.get('tenant')??'';
 return transaction(async db=>{
  const tenant=await tenantContext(db,req.cookies.get(COOKIE)?.value,slug);
  if(!tenant)return reply({error:'tenant_not_found'},404);
  const {rows}=await db.query('SELECT id,name,created_at FROM project ORDER BY created_at DESC,id LIMIT 50');
  return reply({tenant:tenant.slug,role:tenant.role,subscription:tenant.subscription_status,projects:rows});
 });
}
export async function POST(req:NextRequest){
 if(!writeAllowed(req))return reply({error:'origin'},403);
 let input;try{input=await readObject(req,4096);}catch{return reply({error:'invalid_request'},400);}
 if(typeof input.tenant!=='string'||typeof input.name!=='string')return reply({error:'invalid_request'},400);
 const slug=input.tenant,name=input.name.trim();
 if(!name||name.length>120)return reply({error:'invalid_project_name'},400);
 return transaction(async db=>{
  const tenant=await tenantContext(db,req.cookies.get(COOKIE)?.value,slug);
  if(!tenant)return reply({error:'tenant_not_found'},404);
  if(!mayWrite(tenant.role))return reply({error:'forbidden'},403);
  const {rows}=await db.query('INSERT INTO project(tenant_id,name) VALUES($1,$2) RETURNING id,name,created_at',[tenant.id,name]);
  return reply({project:rows[0]},201);
 });
}
