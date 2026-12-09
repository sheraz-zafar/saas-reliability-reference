import {NextRequest, NextResponse} from 'next/server';
import {sameOrigin} from './auth.ts';
export const COOKIE='saas_session';
export function writeAllowed(req:NextRequest){return sameOrigin(req.headers.get('origin'),process.env.APP_ORIGIN);}
export function reply(body:unknown,status=200){return NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});}
export async function readText(req:Request,max:number){
 if(!req.body)return '';
 const declared=Number(req.headers.get('content-length')??0);if(declared>max)throw new RangeError('body_too_large');
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let used=0;
 try {while(true){const chunk=await reader.read();if(chunk.done)break;used+=chunk.value.byteLength;if(used>max){await reader.cancel();throw new RangeError('body_too_large');}chunks.push(chunk.value);}}
 finally{reader.releaseLock();}
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
}
export async function readObject(req:Request,max:number){
 const v=JSON.parse(await readText(req,max));if(!v||typeof v!=='object'||Array.isArray(v))throw new TypeError('invalid_json');return v as Record<string,unknown>;
}
