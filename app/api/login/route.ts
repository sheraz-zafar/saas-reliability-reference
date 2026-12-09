import type { NextRequest } from 'next/server';
import {issueSession} from '../../../lib/auth.ts';
import {transaction} from '../../../lib/db.ts';
import {COOKIE,readObject,reply,writeAllowed} from '../../../lib/http.ts';
export const runtime='nodejs';
export async function POST(req:NextRequest){
 if(!writeAllowed(req))return reply({error:'origin'},403);
 let input;try{input=await readObject(req,4096);}catch{return reply({error:'invalid_request'},400);}
 const {email,password}=input;if(typeof email!=='string'||email.length>254||typeof password!=='string'||password.length>256)return reply({error:'invalid_request'},400);
 const token=await transaction(db=>issueSession(db,email,password));if(!token)return reply({error:'invalid_credentials'},401);
 const out=reply({ok:true});
 out.cookies.set(COOKIE,token,{httpOnly:true,sameSite:'lax',path:'/',secure:process.env.APP_ORIGIN?.startsWith('https:')??true,maxAge:28800});return out;
}
export async function DELETE(req:NextRequest){
 if(!writeAllowed(req))return reply({error:'origin'},403);
 const token=req.cookies.get(COOKIE)?.value;
 if(token){
  const {tokenHash}=await import('../../../lib/auth.ts');
  await transaction(db=>db.query('DELETE FROM session WHERE token_hash=$1',[tokenHash(token)]));
 }
 const out=reply({ok:true});out.cookies.delete(COOKIE);return out;
}
